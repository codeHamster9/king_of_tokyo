import type { Room } from "./rooms.js";
import { roomIsConnected, seatIsConnected } from "./rooms.js";

/**
 * The clock seam. `policy.ts` owns the Decision deadlines, the 60 s Abandon,
 * and the 10 min empty-Room timer; the Hub owns how a fired timer changes the
 * Room.
 *
 * Timers are injected so tests can drive Vitest fake timers (or a manual
 * scheduler) without sleeping. Production uses Node's timers.
 */
export type TimeoutHandle = ReturnType<typeof setTimeout>;

export interface Timers {
  setTimeout(callback: () => void, delayMs: number): TimeoutHandle;
  clearTimeout(handle: TimeoutHandle): void;
}

export const nodeTimers: Timers = {
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimeout: (handle) => clearTimeout(handle),
};

export type PolicyEvent =
  | { readonly type: "decisionTimeout"; readonly decisionId: string }
  | { readonly type: "abandon"; readonly seat: number; readonly token: string }
  | { readonly type: "emptyRoom" };

/** The Hub implements this: a fired clock event goes through the write path. */
export interface PolicyHost {
  onPolicyEvent(room: Room, event: PolicyEvent, now: number): void;
}

/**
 * `reconcile` runs inside the synchronous apply block, after the state change
 * and `version++`, and before the broadcast. It schedules or cancels timers and
 * must not bump `version` and must not await.
 */
export interface RoomPolicy {
  reconcile(room: Room, now: number): void;
  /** A socket attached for `seat`. Cancels an Abandon and the empty-Room timer. */
  attached?(room: Room, seat: number, now: number): void;
  /** The last socket for `seat` detached. Starts the Abandon timer. */
  detached?(room: Room, seat: number, now: number): void;
  /** The Room lost its last connected socket. Starts the empty-Room timer. */
  emptied?(room: Room, now: number): void;
  /** The Room is being destroyed. Clears every timer. */
  dispose?(room: Room): void;
}

/**
 * Decision clock classes (ADR-0014, ADR-0023, v2-plan lock 16). Mandatory
 * pauses (Yield) get 30 s; optional reactions, choices, Mimic offers, and extra
 * turns get 15 s and default to pass.
 */
export const DECISION_CLOCKS = { mandatory: 30, optional: 15 } as const;
export type DecisionClass = keyof typeof DECISION_CLOCKS;

const OPTIONAL_KINDS: ReadonlySet<string> = new Set(["reaction", "choice", "mimic", "extraTurn"]);

/** Yield stays mandatory; every v2.1 pause is optional (ADR-0026). */
export function decisionClassFor(kind: string): DecisionClass {
  return OPTIONAL_KINDS.has(kind) ? "optional" : "mandatory";
}

/** The clock class's duration in seconds. */
export function decisionSeconds(kind: string): number {
  return DECISION_CLOCKS[decisionClassFor(kind)];
}

export const DEFAULT_YIELD_SECONDS = DECISION_CLOCKS.mandatory;
export const DEFAULT_OPTIONAL_SECONDS = DECISION_CLOCKS.optional;
export const DEFAULT_ABANDON_SECONDS = 60;
export const DEFAULT_EMPTY_ROOM_SECONDS = 600;

export interface DeadlinePolicyOptions {
  yieldSeconds?: number | undefined;
  optionalSeconds?: number | undefined;
  abandonSeconds?: number | undefined;
  emptyRoomSeconds?: number | undefined;
  timers?: Timers | undefined;
  /** The same clock the Hub stamps Snapshots with. */
  now?: (() => number) | undefined;
}

interface RoomTimers {
  decisions: Map<string, TimeoutHandle>;
  abandon: Map<number, { handle: TimeoutHandle; token: string }>;
  empty: TimeoutHandle | null;
}

/**
 * Stamps `room.decisionDeadlines` when a Decision appears, fires a default Stay
 * at each deadline, and runs the Abandon and empty-Room clocks. Every fired
 * event is handed to the Hub, which applies it once and broadcasts once.
 */
export function createDeadlinePolicy(
  host: PolicyHost,
  options: DeadlinePolicyOptions = {},
): RoomPolicy {
  const mandatorySeconds = options.yieldSeconds ?? DEFAULT_YIELD_SECONDS;
  const optionalSeconds = options.optionalSeconds ?? DEFAULT_OPTIONAL_SECONDS;
  const abandonMs = (options.abandonSeconds ?? DEFAULT_ABANDON_SECONDS) * 1000;
  const emptyMs = (options.emptyRoomSeconds ?? DEFAULT_EMPTY_ROOM_SECONDS) * 1000;
  const timers = options.timers ?? nodeTimers;
  const now = options.now ?? (() => Date.now());
  const states = new WeakMap<Room, RoomTimers>();

  /** Yield stays mandatory; v2.1's optional class keeps its own 15 s clock. */
  function secondsFor(kind: string): number {
    return decisionClassFor(kind) === "optional" ? optionalSeconds : mandatorySeconds;
  }

  function stateFor(room: Room): RoomTimers {
    let state = states.get(room);
    if (state === undefined) {
      state = { decisions: new Map(), abandon: new Map(), empty: null };
      states.set(room, state);
    }
    return state;
  }

  function clearDecision(state: RoomTimers, decisionId: string): void {
    const handle = state.decisions.get(decisionId);
    if (handle !== undefined) {
      timers.clearTimeout(handle);
      state.decisions.delete(decisionId);
    }
  }

  function clearAbandon(state: RoomTimers, seat: number): void {
    const timer = state.abandon.get(seat);
    if (timer !== undefined) {
      timers.clearTimeout(timer.handle);
      state.abandon.delete(seat);
    }
  }

  function clearEmpty(state: RoomTimers): void {
    if (state.empty !== null) {
      timers.clearTimeout(state.empty);
      state.empty = null;
    }
  }

  function clearAll(state: RoomTimers): void {
    for (const decisionId of [...state.decisions.keys()]) {
      clearDecision(state, decisionId);
    }
    for (const seat of [...state.abandon.keys()]) {
      clearAbandon(state, seat);
    }
    clearEmpty(state);
  }

  return {
    reconcile(room: Room, at: number): void {
      const state = stateFor(room);
      const decisions = [...(room.game?.decisions ?? []), ...(room.game?.pendingDecisions ?? [])];
      const pending = new Set(decisions.map((decision) => decision.id));

      // An answered or dropped Decision releases its timer and deadline.
      for (const decisionId of [...state.decisions.keys()]) {
        if (!pending.has(decisionId)) {
          clearDecision(state, decisionId);
        }
      }
      for (const decisionId of [...room.decisionDeadlines.keys()]) {
        if (!pending.has(decisionId)) {
          room.decisionDeadlines.delete(decisionId);
        }
      }

      for (const decision of decisions) {
        const inFlight = state.decisions.get(decision.id);
        if (inFlight !== undefined) {
          if (!room.decisionDeadlines.has(decision.id)) {
            room.decisionDeadlines.set(
              decision.id,
              new Date(at + secondsFor(decision.kind) * 1000).toISOString(),
            );
          }
          continue;
        }

        const ms = secondsFor(decision.kind) * 1000;
        room.decisionDeadlines.set(decision.id, new Date(at + ms).toISOString());
        const decisionId = decision.id;
        const handle = timers.setTimeout(() => {
          state.decisions.delete(decisionId);
          host.onPolicyEvent(room, { type: "decisionTimeout", decisionId }, now());
        }, ms);
        state.decisions.set(decisionId, handle);
      }

      // A reconnect, kick, or Seat reuse invalidates an Abandon in flight.
      for (const [seat, timer] of [...state.abandon]) {
        const record = room.seats[seat];
        if (
          record === undefined ||
          record.token === null ||
          record.token !== timer.token ||
          seatIsConnected(record)
        ) {
          clearAbandon(state, seat);
        }
      }

      if (state.empty !== null && roomIsConnected(room)) {
        clearEmpty(state);
      }
    },

    attached(room: Room, seat: number): void {
      const state = stateFor(room);
      clearAbandon(state, seat);
      clearEmpty(state);
    },

    detached(room: Room, seat: number): void {
      const state = stateFor(room);
      const record = room.seats[seat];
      if (record === undefined || record.token === null || seatIsConnected(record)) {
        clearAbandon(state, seat);
        return;
      }

      const token = record.token;
      const inFlight = state.abandon.get(seat);
      if (inFlight !== undefined && inFlight.token === token) {
        return;
      }

      clearAbandon(state, seat);
      const handle = timers.setTimeout(() => {
        state.abandon.delete(seat);
        host.onPolicyEvent(room, { type: "abandon", seat, token }, now());
      }, abandonMs);
      state.abandon.set(seat, { handle, token });
    },

    emptied(room: Room): void {
      const state = stateFor(room);
      clearEmpty(state);
      if (room.emptySince === null) {
        return;
      }
      state.empty = timers.setTimeout(() => {
        state.empty = null;
        host.onPolicyEvent(room, { type: "emptyRoom" }, now());
      }, emptyMs);
    },

    dispose(room: Room): void {
      const state = states.get(room);
      if (state === undefined) {
        return;
      }
      clearAll(state);
      states.delete(room);
    },
  };
}
