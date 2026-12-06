import { z } from "zod";
import {
  cardIdSchema,
  faceSchema,
  isoDateTimeSchema,
  monsterIdSchema,
  placeSchema,
  versionSchema,
} from "./common.js";

/**
 * Protocol v2 — the six-Seat, decision-driven wire contract.
 *
 * v2 lives in its own module and is exported as `v2` from the package root so
 * it can be built next to v1. The server swaps to it and the web drops v1 in
 * `IDA-29`/`IDA-30`; nothing here changes the v1 exports.
 *
 * Redaction rules are unchanged from v1 (ADR-0019): the Snapshot is full,
 * `you` is the only personalized block, hidden card knowledge sits in
 * `you.private`, and deck order and tokens never appear.
 */

export const PROTOCOL_VERSION = 2;

/** The v2 content pack id carried by every Snapshot. */
export const CONTENT_PACK = "base-v2";

/** v2 Rooms have six Seats (0..5), whether or not all are occupied. */
export const MAX_SEATS = 6;

/** Room-code normalization and join close codes are shared with v1 (ADR-0015). */
export type { CloseReason } from "./common.js";
export {
  CLOSE_CODES,
  CROCKFORD_ALPHABET,
  closeDetails,
  closeReasonForCode,
  normalizeRoomCode,
} from "./common.js";

export const seatSchema = z
  .number()
  .int()
  .min(0)
  .max(MAX_SEATS - 1);
export type Seat = z.infer<typeof seatSchema>;

export const roomCodeSchema = z.string().length(6);
export type RoomCode = z.infer<typeof roomCodeSchema>;

export const contentPackSchema = z.literal(CONTENT_PACK);
export type ContentPack = z.infer<typeof contentPackSchema>;

const expectedVersion = { expectedVersion: versionSchema } as const;

/* ------------------------------------------------------------------ *
 * Decisions
 * ------------------------------------------------------------------ */

export const DECISION_KINDS = ["yield"] as const;
export const decisionKindSchema = z.enum(DECISION_KINDS);
export type DecisionKind = z.infer<typeof decisionKindSchema>;

export const DECISION_RESPONSES = ["stay", "leave"] as const;
export const decisionResponseSchema = z.enum(DECISION_RESPONSES);
export type DecisionResponse = z.infer<typeof decisionResponseSchema>;

/** A Yield Decision can only defend one of the two Tokyo places. */
export const tokyoPlaceSchema = z.enum(["city", "bay"]);
export type TokyoPlace = z.infer<typeof tokyoPlaceSchema>;

/**
 * A Yield Decision is the v2.0 pause where the defender of City or Bay chooses
 * whether to stay or leave Tokyo. The payload is the public cause of the pause.
 */
export const yieldDecisionPayloadSchema = z.object({
  /** Raw Smash/Attack size that caused the Wound. */
  attack: z.number().int().nonnegative(),
  /** Life Points the defender actually lost. */
  wounds: z.number().int().nonnegative(),
  /** The defended Tokyo place: City or Bay. */
  place: tokyoPlaceSchema,
});
export type YieldDecisionPayload = z.infer<typeof yieldDecisionPayloadSchema>;

/**
 * One generic pause. Every Decision carries who must answer, an absolute
 * server deadline, a typed payload, and the responses it allows. Several may
 * be pending at once (for example City and Bay Yields from one Attack).
 */
export const yieldDecisionSchema = z.object({
  id: z.string().min(1),
  seat: seatSchema,
  kind: z.literal("yield"),
  deadline: isoDateTimeSchema,
  payload: yieldDecisionPayloadSchema,
  responses: z.array(decisionResponseSchema).min(1),
});
export type YieldDecision = z.infer<typeof yieldDecisionSchema>;

/** Add future kinds (v2.1 reactions, targets, payments) to this union. */
export const decisionSchema = z.discriminatedUnion("kind", [yieldDecisionSchema]);
export type Decision = z.infer<typeof decisionSchema>;

/** The one Command that answers any pending Decision. */
export const answerDecisionSchema = z.object({
  ...expectedVersion,
  type: z.literal("answerDecision"),
  decisionId: z.string().min(1),
  response: decisionResponseSchema,
});
export type AnswerDecisionCommand = z.infer<typeof answerDecisionSchema>;

/* ------------------------------------------------------------------ *
 * Commands
 * ------------------------------------------------------------------ */

export const commandSchema = z.discriminatedUnion("type", [
  z.object({ ...expectedVersion, type: z.literal("claimMonster"), monsterId: monsterIdSchema }),
  z.object({ ...expectedVersion, type: z.literal("releaseMonster") }),
  z.object({ ...expectedVersion, type: z.literal("setReady"), ready: z.boolean() }),
  z.object({ ...expectedVersion, type: z.literal("startGame") }),
  z.object({ ...expectedVersion, type: z.literal("kick"), seat: seatSchema }),
  z.object({
    ...expectedVersion,
    type: z.literal("roll"),
    reroll: z.array(z.number().int().nonnegative()).max(8),
  }),
  z.object({ ...expectedVersion, type: z.literal("commitRoll") }),
  z.object({
    ...expectedVersion,
    type: z.literal("buy"),
    slot: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    /**
     * Battery Monster only: Energy loaded from the reserve onto the card. The
     * engine treats an omitted value as 0 and rejects it on every other card.
     */
    energy: z.number().int().nonnegative().optional(),
  }),
  z.object({ ...expectedVersion, type: z.literal("sweep") }),
  z.object({ ...expectedVersion, type: z.literal("endTurn") }),
  answerDecisionSchema,
]);
export type Command = z.infer<typeof commandSchema>;
export type CommandType = Command["type"];

export const errorCodeSchema = z.enum([
  "stale_version",
  "not_seated",
  "not_host",
  "illegal_phase",
  "not_your_turn",
  "illegal_roll",
  "illegal_purchase",
  "unknown_decision",
  "seat_taken",
  "unknown_command",
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/* ------------------------------------------------------------------ *
 * Snapshot
 * ------------------------------------------------------------------ */

export const resultStandingSchema = z.object({
  seat: seatSchema,
  monsterId: monsterIdSchema,
  vp: z.number().int().nonnegative(),
  life: z.number().int().nonnegative(),
  eliminated: z.boolean(),
});
export type ResultStanding = z.infer<typeof resultStandingSchema>;

export const resultViewSchema = z.object({
  winnerSeat: seatSchema.nullable(),
  standings: z.array(resultStandingSchema),
});
export type ResultView = z.infer<typeof resultViewSchema>;

export const roomSeatSchema = z.object({
  seat: seatSchema,
  occupied: z.boolean(),
  monsterId: monsterIdSchema.nullable(),
  ready: z.boolean(),
  connected: z.boolean(),
});
export type RoomSeat = z.infer<typeof roomSeatSchema>;

export const roomViewSchema = z.object({
  code: roomCodeSchema,
  phase: z.enum(["lobby", "playing"]),
  hostSeat: seatSchema,
  gameNumber: z.number().int().nonnegative(),
  seats: z.array(roomSeatSchema).length(MAX_SEATS),
  lastResult: resultViewSchema.nullable(),
});
export type RoomView = z.infer<typeof roomViewSchema>;

export const monsterViewSchema = z.object({
  seat: seatSchema,
  monsterId: monsterIdSchema,
  life: z.number().int().nonnegative(),
  maxLife: z.number().int().nonnegative(),
  vp: z.number().int().nonnegative(),
  energy: z.number().int().nonnegative(),
  place: placeSchema,
  keeps: z.array(cardIdSchema),
  eliminated: z.boolean(),
});
export type MonsterView = z.infer<typeof monsterViewSchema>;

/**
 * v2.0 keeps v1's pause names: `awaitingYield` is the phase while Yield
 * Decisions are pending. v2.1 reactions will not add new public phases.
 */
export const gamePhaseSchema = z.enum(["awaitingRoll", "awaitingYield", "buying"]);
export type GamePhase = z.infer<typeof gamePhaseSchema>;

export const gameViewSchema = z.object({
  phase: gamePhaseSchema,
  firstSeat: seatSchema,
  turn: z.object({ seat: seatSchema, number: z.number().int().positive() }),
  monsters: z.array(monsterViewSchema).max(MAX_SEATS),
  dice: z.array(faceSchema).max(8),
  /** The acting Seat's dice pool: 6 + Extra Head, capped at 8. */
  diceCount: z.number().int().min(1).max(8),
  /** 0..4: Giant Brain grants a fourth throw. */
  rollsUsed: z.number().int().min(0).max(4),
  /** The acting Seat's maximum throws: 3 + Giant Brain. */
  throwsPerTurn: z.number().int().min(1),
  /** Every pending Decision, public and in no particular order. */
  decisions: z.array(decisionSchema),
  shop: z.array(cardIdSchema.nullable()).length(3),
  /** Effective cost per slot for the acting Seat; null when sold out. */
  shopCosts: z.array(z.number().int().nonnegative().nullable()).length(3),
  /** Never the deck order. */
  deckCount: z.number().int().nonnegative(),
  discard: z.array(cardIdSchema),
});
export type GameView = z.infer<typeof gameViewSchema>;

/**
 * Hidden knowledge that must never reach another Operator. v2.0 has no peeks,
 * so `peekedCardIds` is always present and empty; v2.1 fills it in.
 */
export const privateViewSchema = z.object({
  peekedCardIds: z.array(cardIdSchema),
});
export type PrivateView = z.infer<typeof privateViewSchema>;

/** The only per-Operator block; everything else is identical for everyone. */
export const youViewSchema = z.object({
  seat: seatSchema,
  isHost: z.boolean(),
  isYourTurn: z.boolean(),
  canAnswerDecision: z.boolean(),
  private: privateViewSchema,
});
export type YouView = z.infer<typeof youViewSchema>;

export const snapshotSchema = z.object({
  version: versionSchema,
  serverTime: isoDateTimeSchema,
  contentPack: contentPackSchema,
  room: roomViewSchema,
  game: gameViewSchema.nullable(),
  you: youViewSchema,
});
export type Snapshot = z.infer<typeof snapshotSchema>;

export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("snapshot"), snapshot: snapshotSchema }),
  z.object({
    type: z.literal("error"),
    code: errorCodeSchema,
    message: z.string(),
    snapshot: snapshotSchema.optional(),
  }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;

export type SnapshotMessage = Extract<ServerMessage, { type: "snapshot" }>;
export type ErrorMessage = Extract<ServerMessage, { type: "error" }>;
