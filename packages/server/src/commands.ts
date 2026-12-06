import type {
  ContentPack,
  Command as EngineCommand,
  DecisionAnswer as EngineDecisionAnswer,
  GameSeat,
  GameState,
  Rng,
} from "@kot/engine";
import { createGame, defaultResponse, eliminateMonster, step } from "@kot/engine";
import type { Command, ErrorCode, DecisionAnswer as WireDecisionAnswer } from "@kot/protocol";
import type { Room, SocketLike } from "./rooms.js";
import { clearSeat, occupiedSeats, passHostClockwise, seatIsConnected } from "./rooms.js";

export interface ApplyContext {
  contentPack: ContentPack;
  rng: Rng;
}

export type ApplyResult =
  | { readonly ok: true; readonly kickedSockets: readonly SocketLike[] }
  | { readonly ok: false; readonly code: ErrorCode; readonly message: string };

const ROOM_COMMANDS: ReadonlySet<Command["type"]> = new Set([
  "claimMonster",
  "releaseMonster",
  "setReady",
  "startGame",
  "kick",
]);

/**
 * The single synchronous write path (docs/state.md):
 * version check → authorize → apply/step → version++ → settle a crown.
 * The caller reconciles policy and broadcasts after this returns.
 */
export function applyCommand(
  room: Room,
  seat: number,
  command: Command,
  context: ApplyContext,
): ApplyResult {
  // Check the version first: a stale Command is answered as stale even when it
  // would also be illegal, with the current Snapshot and no mutation.
  if (command.expectedVersion !== room.version) {
    return {
      ok: false,
      code: "stale_version",
      message: `expected version ${command.expectedVersion}, Room is at ${room.version}`,
    };
  }

  const denial = authorize(room, seat, command, context.contentPack);
  if (denial !== null) {
    return denial;
  }

  const kickedSockets = ROOM_COMMANDS.has(command.type)
    ? applyRoomCommand(room, seat, command, context)
    : applyGameCommand(room, seat, command, context);

  if (!kickedSockets.ok) {
    return kickedSockets;
  }

  room.version += 1;
  return kickedSockets;
}

type Denial = { ok: false; code: ErrorCode; message: string };

function authorize(room: Room, seat: number, command: Command, pack: ContentPack): Denial | null {
  if (room.seats[seat]?.token == null) {
    return deny("not_seated", "this connection is not seated in the Room");
  }

  if (ROOM_COMMANDS.has(command.type)) {
    return authorizeRoom(room, seat, command, pack);
  }
  return authorizeGame(room, seat, command, pack);
}

function authorizeRoom(
  room: Room,
  seat: number,
  command: Command,
  pack: ContentPack,
): Denial | null {
  if (room.phase !== "lobby" || room.game !== null) {
    return deny("illegal_phase", "Room Commands are lobby-only");
  }

  switch (command.type) {
    case "claimMonster": {
      if (!pack.monsters.some((monster) => monster.id === command.monsterId)) {
        return deny("unknown_command", `unknown Monster "${command.monsterId}"`);
      }
      const taken = room.seats.some(
        (candidate, index) =>
          index !== seat && candidate.token !== null && candidate.monsterId === command.monsterId,
      );
      return taken ? deny("seat_taken", `Monster "${command.monsterId}" is already claimed`) : null;
    }
    case "setReady":
      if (command.ready && room.seats[seat]?.monsterId == null) {
        return deny("illegal_phase", "claim a Monster before becoming Ready");
      }
      return null;
    case "startGame":
      return authorizeStart(room, seat);
    case "kick": {
      if (room.hostSeat !== seat) {
        return deny("not_host", "only the Host can kick");
      }
      if (command.seat === seat) {
        return deny("illegal_phase", "the Host cannot kick itself");
      }
      if (room.seats[command.seat]?.token == null) {
        return deny("illegal_phase", "that Seat is empty");
      }
      return null;
    }
    case "releaseMonster":
      return null;
    default:
      return deny("unknown_command", `"${command.type}" is not a Room Command`);
  }
}

function authorizeStart(room: Room, seat: number): Denial | null {
  if (room.hostSeat !== seat) {
    return deny("not_host", "only the Host can start the Game");
  }
  const occupied = occupiedSeats(room);
  if (occupied.length < 2 || occupied.length > room.seats.length) {
    return deny("illegal_phase", "a Game needs 2–6 Operators");
  }
  for (const index of occupied) {
    const record = room.seats[index];
    if (record === undefined || record.monsterId === null) {
      return deny("illegal_phase", "every Operator must claim a Monster");
    }
    if (!record.ready) {
      return deny("illegal_phase", "every Operator must be Ready");
    }
  }
  return null;
}

function authorizeGame(
  room: Room,
  seat: number,
  command: Command,
  pack: ContentPack,
): Denial | null {
  const game = room.game;
  if (room.phase !== "playing" || game === null || game.phase === "ended") {
    return deny("illegal_phase", "no Game is running");
  }

  if (command.type === "answerDecision") {
    if (game.phase !== "awaitingYield") {
      return deny("unknown_decision", "no Decision is open");
    }
    const decision =
      (game.decisions ?? []).find((candidate) => candidate.id === command.decisionId) ??
      (game.pendingDecisions ?? []).find((candidate) => candidate.id === command.decisionId);
    if (decision === undefined) {
      return deny("unknown_decision", "that Decision is no longer open");
    }
    if (decision.seat !== seat) {
      return deny("not_your_turn", "the Decision belongs to another Seat");
    }
    return null;
  }

  if (game.turn.seat !== seat) {
    return deny("not_your_turn", "it is not your Turn");
  }

  switch (command.type) {
    case "roll":
    case "commitRoll":
      return game.phase === "awaitingRoll"
        ? null
        : deny("illegal_phase", "the Game is not waiting for a roll");
    case "buy":
    case "sweep":
    case "endTurn":
      return game.phase === "buying"
        ? null
        : deny("illegal_phase", "the Game is not in the buy step");
    case "activate":
      return authorizeActivate(game, seat, command.cardId, pack);
    default:
      return deny("unknown_command", `"${command.type}" is not a Game Command`);
  }
}

/**
 * Activated Keeps are legal on their owner's own Turn when the card is in their
 * Keeps (or Mimicked), the timing allows the current phase, and they can pay.
 * The engine re-checks every one of these; this is the wire-level denial that
 * keeps an obviously illegal activation out of `step`.
 */
function authorizeActivate(
  game: GameState,
  seat: number,
  cardId: string,
  pack: ContentPack,
): Denial | null {
  const monster = game.monsters.find((candidate) => candidate.seat === seat);
  if (monster === undefined || monster.eliminated) {
    return deny("illegal_phase", "your Monster is not in play");
  }
  // A Mimic copy is activated as if it were the copied Keep.
  const owned =
    monster.keeps.includes(cardId) ||
    (monster.mimic !== undefined && monster.mimic.cardId === cardId);
  if (!owned) {
    return deny("illegal_phase", "you do not hold that activated card");
  }
  const definition = pack.cards.find((card) => card.id === cardId);
  if (definition === undefined) {
    return deny("unknown_command", `unknown card "${cardId}"`);
  }
  const activated = definition.effects.find((effect) => effect.type === "activated");
  const parasitic = definition.effects.some(
    (effect) => effect.type === "special" && effect.special === "parasiticTentacles",
  );
  if (activated === undefined && !parasitic) {
    return deny("unknown_command", `"${cardId}" has no activated ability`);
  }
  if (activated?.type === "activated" && activated.timing === "buying" && game.phase !== "buying") {
    return deny("illegal_phase", "that card is activated only while buying");
  }
  const cost = activated?.type === "activated" ? (activated.cost?.energy ?? 0) : 0;
  if (monster.energy < cost) {
    return deny("illegal_purchase", "not enough Energy to activate that card");
  }
  return null;
}

function applyRoomCommand(
  room: Room,
  seat: number,
  command: Command,
  context: ApplyContext,
): ApplyResult {
  switch (command.type) {
    case "claimMonster": {
      const record = room.seats[seat];
      if (record !== undefined) {
        record.monsterId = command.monsterId;
        record.ready = false;
      }
      return { ok: true, kickedSockets: [] };
    }
    case "releaseMonster": {
      const record = room.seats[seat];
      if (record !== undefined) {
        record.monsterId = null;
        record.ready = false;
      }
      return { ok: true, kickedSockets: [] };
    }
    case "setReady": {
      const record = room.seats[seat];
      if (record !== undefined) {
        record.ready = command.ready;
      }
      return { ok: true, kickedSockets: [] };
    }
    case "startGame": {
      const seats: GameSeat[] = occupiedSeats(room).map((index) => {
        const record = room.seats[index];
        return { seat: index, monsterId: record?.monsterId ?? "" };
      });
      room.game = createGame(seats, context.contentPack, context.rng);
      room.gameNumber += 1;
      room.phase = "playing";
      room.lastResult = null;
      return { ok: true, kickedSockets: [] };
    }
    case "kick": {
      const target = room.seats[command.seat];
      const kicked = target === undefined ? [] : [...target.sockets];
      if (target !== undefined && target.token !== null) {
        room.revokedTokens.add(target.token);
        target.monsterId = null;
        target.ready = false;
        target.token = null;
        target.sockets.clear();
      }
      return { ok: true, kickedSockets: kicked };
    }
    default:
      return {
        ok: false,
        code: "unknown_command",
        message: `"${command.type}" is not a Room Command`,
      };
  }
}

function applyGameCommand(
  room: Room,
  seat: number,
  command: Command,
  context: ApplyContext,
): ApplyResult {
  const game = room.game;
  if (game === null) {
    return { ok: false, code: "illegal_phase", message: "no Game is running" };
  }

  const next = step(game, translate(command, seat), context.contentPack, context.rng);
  if (next === game) {
    return { ok: false, ...unchangedError(command) };
  }

  commitGame(room, next);
  return { ok: true, kickedSockets: [] };
}

/**
 * A Decision deadline: re-check that the Decision is still pending, then apply
 * its documented default through the engine and the same versioned path. Yields
 * default to `stay`; every v2.1 pause defaults to `pass`. Several Decisions may
 * be pending; only this one is answered (ADR-0023, ADR-0026).
 */
export function applyDecisionTimeout(
  room: Room,
  decisionId: string,
  context: ApplyContext,
): boolean {
  const game = room.game;
  if (game === null || game.phase !== "awaitingYield" || game.result !== null) {
    return false;
  }

  const yieldDecision = (game.decisions ?? []).find((candidate) => candidate.id === decisionId);
  const pendingDecision = (game.pendingDecisions ?? []).find(
    (candidate) => candidate.id === decisionId,
  );
  const decision = yieldDecision ?? pendingDecision;
  if (decision === undefined) {
    return false;
  }

  const response = pendingDecision === undefined ? "stay" : defaultResponse(pendingDecision);
  const next = step(
    game,
    { type: "answerDecision", seat: decision.seat, decisionId, response },
    context.contentPack,
    context.rng,
  );
  if (next === game) {
    return false;
  }

  commitGame(room, next);
  room.version += 1;
  return true;
}

/**
 * An Abandon clock event: remove the Operator, free the Seat, eliminate its
 * Monster, revoke the token, and pass Host clockwise (ADR-0011, ADR-0013).
 * Returns false if the Operator reconnected or the Seat was already reused.
 */
export function applyAbandon(
  room: Room,
  seat: number,
  token: string,
  context: ApplyContext,
): boolean {
  const record = room.seats[seat];
  if (record === undefined || record.token !== token || seatIsConnected(record)) {
    return false;
  }

  if (room.game !== null) {
    // The Abandon passes the Turn through the normal start-of-turn path, so it
    // needs the same pack/RNG as every other transition.
    commitGame(room, eliminateMonster(room.game, seat, context.contentPack, context.rng));
  }

  room.revokedTokens.add(token);
  clearSeat(room, seat);
  if (room.hostSeat === seat) {
    passHostClockwise(room);
  }
  room.version += 1;
  return true;
}

/** Swaps in a Game, or turns a finished one into a lobby crown. */
function commitGame(room: Room, next: GameState): void {
  if (next.phase === "ended" || next.result !== null) {
    settleCrown(room, next);
  } else {
    room.game = next;
  }
}

function translate(command: Command, seat: number): EngineCommand {
  switch (command.type) {
    case "roll":
      return { type: "roll", seat, reroll: command.reroll };
    case "commitRoll":
      return { type: "commitRoll", seat };
    case "answerDecision":
      return {
        type: "answerDecision",
        seat,
        decisionId: command.decisionId,
        response: command.response,
        ...(command.answer === undefined ? {} : { answer: engineAnswer(command.answer) }),
      };
    case "activate":
      return {
        type: "activate",
        seat,
        cardId: command.cardId,
        ...(command.targetSeat === undefined ? {} : { targetSeat: command.targetSeat }),
        ...(command.dieIndex === undefined ? {} : { dieIndex: command.dieIndex }),
        ...(command.face === undefined ? {} : { face: command.face }),
        ...(command.amount === undefined ? {} : { amount: command.amount }),
        ...(command.keepCardId === undefined ? {} : { keepCardId: command.keepCardId }),
        ...(command.buy === undefined ? {} : { buy: command.buy }),
      };
    case "buy":
      return {
        type: "buy",
        seat,
        slot: command.slot,
        ...(command.energy === undefined ? {} : { energy: command.energy }),
      };
    case "sweep":
      return { type: "sweep", seat };
    case "endTurn":
      return { type: "endTurn", seat };
    default:
      throw new Error(`"${command.type}" is not an engine Command`);
  }
}

/** Copies only the fields the answer actually carries (exact optional types). */
function engineAnswer(answer: WireDecisionAnswer): EngineDecisionAnswer {
  return {
    ...(answer.seat === undefined ? {} : { seat: answer.seat }),
    ...(answer.dieIndex === undefined ? {} : { dieIndex: answer.dieIndex }),
    ...(answer.face === undefined ? {} : { face: answer.face }),
    ...(answer.cardIds === undefined ? {} : { cardIds: answer.cardIds }),
    ...(answer.amount === undefined ? {} : { amount: answer.amount }),
    ...(answer.cardId === undefined ? {} : { cardId: answer.cardId }),
    ...(answer.buy === undefined ? {} : { buy: answer.buy }),
  };
}

function unchangedError(command: Command): { code: ErrorCode; message: string } {
  switch (command.type) {
    case "roll":
    case "commitRoll":
      return { code: "illegal_roll", message: "that throw is not legal" };
    case "buy":
    case "sweep":
      return { code: "illegal_purchase", message: "that purchase is not legal" };
    case "answerDecision":
      return { code: "unknown_decision", message: "that Decision is no longer open" };
    case "activate":
      return { code: "illegal_phase", message: "that activation is not legal now" };
    default:
      return { code: "illegal_phase", message: "that Command is not legal now" };
  }
}

/** The crown destroys the Game and returns the Room to the lobby (ADR-0015). */
function settleCrown(room: Room, game: GameState): void {
  room.lastResult = game.result;
  room.game = null;
  room.phase = "lobby";
  room.decisionDeadlines.clear();
  for (const seat of room.seats) {
    seat.ready = false;
  }
}

function deny(code: ErrorCode, message: string): Denial {
  return { ok: false, code, message };
}
