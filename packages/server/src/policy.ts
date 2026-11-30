import type { Room } from "./rooms.js";

/**
 * The clock seam. IDA-21 replaces this default with timers for the 30 s Yield,
 * the 60 s Abandon, and the 10 min empty Room. This ticket only needs the
 * absolute Prompt deadline stamped into every Snapshot, so the browser can
 * render its countdown without owning a clock.
 *
 * `reconcile` runs inside the synchronous apply block, after the state change
 * and `version++`, and before the broadcast. It must not bump `version` and
 * must not await.
 */
export interface RoomPolicy {
  reconcile(room: Room, now: number): void;
  /** A socket attached for `seat`. IDA-21 cancels install/gaps here. */
  attached?(room: Room, seat: number, now: number): void;
  /** A socket detached for `seat`. IDA-21 starts the Abandon timer here. */
  detached?(room: Room, seat: number, now: number): void;
  /** The Room lost its last socket. IDA-21 starts the empty-Room timer here. */
  emptied?(room: Room, now: number): void;
  /** The Room is being destroyed. IDA-21 clears every timer here. */
  dispose?(room: Room): void;
}

export const DEFAULT_YIELD_SECONDS = 30;
export const DEFAULT_ABANDON_SECONDS = 60;
export const DEFAULT_EMPTY_ROOM_SECONDS = 600;

export interface DeadlinePolicyOptions {
  yieldSeconds?: number;
}

/**
 * Stamps `room.promptDeadline` when a new Prompt appears and clears it when the
 * Prompt resolves. No timers yet; that is IDA-21's job.
 */
export function createDeadlinePolicy(options: DeadlinePolicyOptions = {}): RoomPolicy {
  const yieldMs = (options.yieldSeconds ?? DEFAULT_YIELD_SECONDS) * 1000;
  const promptIds = new WeakMap<Room, string>();

  return {
    reconcile(room: Room, now: number): void {
      const prompt = room.game?.prompt ?? null;
      if (prompt === null) {
        room.promptDeadline = null;
        promptIds.delete(room);
        return;
      }
      if (promptIds.get(room) === prompt.id && room.promptDeadline !== null) {
        return;
      }
      room.promptDeadline = new Date(now + yieldMs).toISOString();
      promptIds.set(room, prompt.id);
    },
  };
}
