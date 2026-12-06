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
 * The wire contract from `docs/protocol.md`. `@kot/protocol` deliberately has
 * no dependency: it must be safe for the browser to import at runtime.
 */

export type { CloseReason, Face, Place, Version } from "./common.js";
export {
  CLOSE_CODES,
  CROCKFORD_ALPHABET,
  cardIdSchema,
  closeDetails,
  closeReasonForCode,
  FACES,
  faceSchema,
  isoDateTimeSchema,
  monsterIdSchema,
  normalizeRoomCode,
  PLACES,
  placeSchema,
  versionSchema,
} from "./common.js";

export const PROTOCOL_VERSION = 1;

export const seatSchema = z.number().int().min(0).max(3);
export type Seat = z.infer<typeof seatSchema>;

const expectedVersion = { expectedVersion: versionSchema } as const;

/** Every Command carries the Snapshot version its sender last saw. */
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
  }),
  z.object({ ...expectedVersion, type: z.literal("sweep") }),
  z.object({ ...expectedVersion, type: z.literal("endTurn") }),
  z.object({
    ...expectedVersion,
    type: z.literal("answerPrompt"),
    promptId: z.string().min(1),
    choice: z.enum(["stay", "leave"]),
  }),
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
  "unknown_prompt",
  "seat_taken",
  "unknown_command",
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

const resultStandingSchema = z.object({
  seat: seatSchema,
  monsterId: monsterIdSchema,
  vp: z.number().int().nonnegative(),
  life: z.number().int().nonnegative(),
  eliminated: z.boolean(),
});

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
  code: z.string().length(6),
  phase: z.enum(["lobby", "playing"]),
  hostSeat: seatSchema,
  gameNumber: z.number().int().nonnegative(),
  seats: z.array(roomSeatSchema).length(4),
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

export const promptViewSchema = z.object({
  id: z.string().min(1),
  seat: seatSchema,
  kind: z.literal("yield"),
  deadline: isoDateTimeSchema,
  /** Raw Smash/Attack size that caused the Wound. */
  attack: z.number().int().nonnegative(),
  /** Life Points the defender actually lost. */
  wounds: z.number().int().nonnegative(),
});
export type PromptView = z.infer<typeof promptViewSchema>;

export const gameViewSchema = z.object({
  phase: z.enum(["awaitingRoll", "awaitingYield", "buying"]),
  firstSeat: seatSchema,
  turn: z.object({ seat: seatSchema, number: z.number().int().positive() }),
  monsters: z.array(monsterViewSchema),
  dice: z.array(faceSchema).max(8),
  /** The acting Seat's dice pool: 6 + Extra Head, capped at 8. */
  diceCount: z.number().int().min(1).max(8),
  /** 0..4: Giant Brain grants a fourth throw. */
  rollsUsed: z.number().int().min(0).max(4),
  /** The acting Seat's maximum throws: 3 + Giant Brain. */
  throwsPerTurn: z.number().int().min(1),
  prompt: promptViewSchema.nullable(),
  shop: z.array(cardIdSchema.nullable()).length(3),
  /** Effective cost per slot for the acting Seat; null when sold out. */
  shopCosts: z.array(z.number().int().nonnegative().nullable()).length(3),
  deckCount: z.number().int().nonnegative(),
  discard: z.array(cardIdSchema),
});
export type GameView = z.infer<typeof gameViewSchema>;

export const youViewSchema = z.object({
  seat: seatSchema,
  isHost: z.boolean(),
  isYourTurn: z.boolean(),
  canAnswerPrompt: z.boolean(),
});
export type YouView = z.infer<typeof youViewSchema>;

export const snapshotSchema = z.object({
  version: versionSchema,
  serverTime: isoDateTimeSchema,
  contentPack: z.string().min(1),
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

/**
 * Protocol v2 is what the server speaks since `IDA-29`. The v1 names above
 * stay exported only so the web client keeps compiling until `IDA-30`.
 * Everything version-specific lives in the `v2` namespace and the `*V2`
 * named types.
 */
export type {
  AnswerDecisionCommand,
  Command as CommandV2,
  Decision,
  DecisionKind,
  DecisionResponse,
  ErrorCode as ErrorCodeV2,
  GameView as GameViewV2,
  MonsterView as MonsterViewV2,
  PrivateView,
  RoomSeat as RoomSeatV2,
  RoomView as RoomViewV2,
  Seat as SeatV2,
  ServerMessage as ServerMessageV2,
  Snapshot as SnapshotV2,
  TokyoPlace,
  YieldDecision,
  YieldDecisionPayload,
  YouView as YouViewV2,
} from "./v2.js";
export * as v2 from "./v2.js";
export {
  answerDecisionSchema,
  decisionKindSchema,
  decisionResponseSchema,
  decisionSchema,
  privateViewSchema,
} from "./v2.js";
