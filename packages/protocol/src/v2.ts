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
 * The package root re-exports this module as the only wire contract (`IDA-30`
 * removed the v1 exports). The server and web both import these names directly.
 *
 * Redaction rules are unchanged from v1 (ADR-0019): the Snapshot is full,
 * `you` is the only personalized block, hidden card knowledge sits in
 * `you.private`, and deck order never appears.
 */

export const PROTOCOL_VERSION = 2;

/** The v2 content pack id carried by every Snapshot. */
export const CONTENT_PACK = "base-v2";

/** v2 Rooms have six Seats (0..5), whether or not all are occupied. */
export const MAX_SEATS = 6;

/** Room-code normalization and join close codes are shared package helpers (ADR-0015). */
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

/**
 * The pack id a Room was created with. `base-v2` is the only pack production
 * serves, but `HubOptions.contentPack` accepts a fixture, so the wire must not
 * reject a non-`base-v2` id (docs/protocol.md § Snapshot).
 */
export const contentPackSchema = z.string().min(1);
export type ContentPack = z.infer<typeof contentPackSchema>;

const expectedVersion = { expectedVersion: versionSchema } as const;

/* ------------------------------------------------------------------ *
 * Decisions
 * ------------------------------------------------------------------ */

export const DECISION_KINDS = ["yield", "choice", "mimic", "extraTurn"] as const;
export const decisionKindSchema = z.enum(DECISION_KINDS);
export type DecisionKind = z.infer<typeof decisionKindSchema>;

/**
 * Every answer a Decision may take. Yield keeps its v2.0 stay/leave; v2.1
 * optional pauses answer accept/pass (ADR-0023, ADR-0026).
 */
export const DECISION_RESPONSES = ["stay", "leave", "accept", "pass"] as const;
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
 * The trigger events v2.1 pauses can name (ADR-0024, ADR-0026). Mirrors the
 * engine's `TriggerEvent`; the protocol package has no runtime dependency on
 * the engine, so the literal set lives here too.
 */
export const TRIGGER_EVENTS = [
  "attack",
  "damaged",
  "buy",
  "energyGain",
  "death",
  "endOfTurn",
  "startOfTurn",
  "rollPattern",
  "otherRoll",
  "yield",
  "reveal",
] as const;
export const triggerEventSchema = z.enum(TRIGGER_EVENTS);
export type TriggerEvent = z.infer<typeof triggerEventSchema>;

/** The typed questions a choice pause may ask (ADR-0026). */
export const CHOICE_KINDS = [
  "targetMonster",
  "targetKeep",
  "targetDie",
  "payEnergy",
  "peekDeck",
  "buyRevealed",
  "discardKeep",
  "confirm",
] as const;
export const choiceKindSchema = z.enum(CHOICE_KINDS);
export type ChoiceKind = z.infer<typeof choiceKindSchema>;

/**
 * A v2.1 choice pause: a triggered card asks its owner to pick a target, die,
 * Keep, payment, or confirmation. `options` is the public set the answer must
 * come from; hidden cards never appear here (see `you.private`).
 */
export const choiceDecisionPayloadSchema = z.object({
  /** The event that fired the trigger. */
  event: triggerEventSchema,
  /** The Keep card whose trigger is asking. */
  cardId: cardIdSchema,
  /** Index of the TriggerEffect inside the card's effects array. */
  triggerIndex: z.number().int().nonnegative(),
  /** The Seat whose action caused the event. */
  source: seatSchema,
  choice: choiceKindSchema,
  /** Public options: Seats, die indexes, card ids, or costs. */
  options: z.array(z.string()),
  /** The Shop slot when the choice is about a revealed card. */
  slot: z.number().int().nonnegative().optional(),
});
export type ChoiceDecisionPayload = z.infer<typeof choiceDecisionPayloadSchema>;

/** A Mimic pause offers the owner another Monster's Keep to copy. */
export const mimicDecisionPayloadSchema = z.object({
  source: seatSchema,
  /** Keep card ids the Mimic owner may copy. */
  options: z.array(cardIdSchema),
  /** 1 when spending Energy at the start of a turn to move the token. */
  cost: z.number().int().nonnegative(),
});
export type MimicDecisionPayload = z.infer<typeof mimicDecisionPayloadSchema>;

/** An extra-turn pause asks whether to accept Frenzy or Freeze Time. */
export const extraTurnDecisionPayloadSchema = z.object({
  source: seatSchema,
  dicePenalty: z.number().int().nonnegative(),
  cardId: cardIdSchema,
});
export type ExtraTurnDecisionPayload = z.infer<typeof extraTurnDecisionPayloadSchema>;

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

export const choiceDecisionSchema = z.object({
  id: z.string().min(1),
  seat: seatSchema,
  kind: z.literal("choice"),
  deadline: isoDateTimeSchema,
  payload: choiceDecisionPayloadSchema,
  responses: z.array(decisionResponseSchema).min(1),
});
export type ChoiceDecision = z.infer<typeof choiceDecisionSchema>;

export const mimicDecisionSchema = z.object({
  id: z.string().min(1),
  seat: seatSchema,
  kind: z.literal("mimic"),
  deadline: isoDateTimeSchema,
  payload: mimicDecisionPayloadSchema,
  responses: z.array(decisionResponseSchema).min(1),
});
export type MimicDecision = z.infer<typeof mimicDecisionSchema>;

export const extraTurnDecisionSchema = z.object({
  id: z.string().min(1),
  seat: seatSchema,
  kind: z.literal("extraTurn"),
  deadline: isoDateTimeSchema,
  payload: extraTurnDecisionPayloadSchema,
  responses: z.array(decisionResponseSchema).min(1),
});
export type ExtraTurnDecision = z.infer<typeof extraTurnDecisionSchema>;

/** Every pause the v2.1 engine can put on the wire (ADR-0023, ADR-0026). */
export const decisionSchema = z.discriminatedUnion("kind", [
  yieldDecisionSchema,
  choiceDecisionSchema,
  mimicDecisionSchema,
  extraTurnDecisionSchema,
]);
export type Decision = z.infer<typeof decisionSchema>;
export type PendingDecision = ChoiceDecision | MimicDecision | ExtraTurnDecision;

/** The value part of an `accept`: a target Seat, die, card, or amount. */
export const decisionAnswerSchema = z.object({
  /** targetMonster / healOther: the chosen Seat. */
  seat: seatSchema.optional(),
  /** targetDie / changeDie / rerollOtherDie: index into `dice`. */
  dieIndex: z.number().int().nonnegative().optional(),
  /** changeDie: the face to set. */
  face: faceSchema.optional(),
  /** targetKeep / discardKeep: the chosen Keep card ids. */
  cardIds: z.array(cardIdSchema).optional(),
  /** healOther / payEnergy: Life or Energy chosen. */
  amount: z.number().int().nonnegative().optional(),
  /** buyRevealed: the card the answering Seat wants to buy. */
  cardId: cardIdSchema.optional(),
  /** Made in a Lab: buy the peeked card instead of only looking. */
  buy: z.boolean().optional(),
});
export type DecisionAnswer = z.infer<typeof decisionAnswerSchema>;

/**
 * The one Command that answers any pending Decision. `response` must be one of
 * the Decision's advertised responses; `answer` carries the value for a
 * choice, such as the chosen Seat, die, Keep, or amount.
 */
export const answerDecisionSchema = z.object({
  ...expectedVersion,
  type: z.literal("answerDecision"),
  decisionId: z.string().min(1),
  response: decisionResponseSchema,
  answer: decisionAnswerSchema.optional(),
});
export type AnswerDecisionCommand = z.infer<typeof answerDecisionSchema>;

/* ------------------------------------------------------------------ *
 * Commands
 * ------------------------------------------------------------------ */

/**
 * Use an activated Keep the caller owns (or is Mimicking) on their own Turn.
 * The payload is the same choice fields a Decision answer carries, because an
 * activation can need a target, die, amount, Keep, or buy confirmation:
 *
 * - Healing Ray: `targetSeat` + `amount` (2 Energy per Life, no overheal)
 * - Herd Culler / Plot Twist / Stretchy: `dieIndex` (+ `face` for any result)
 * - Made in a Lab: no payload to look, `buy: true` to buy the peeked card
 * - Parasitic Tentacles: `targetSeat` + `keepCardId`
 */
export const activateCommandSchema = z.object({
  ...expectedVersion,
  type: z.literal("activate"),
  cardId: cardIdSchema,
  /** targetMonster / Parasitic Tentacles: the chosen opponent. */
  targetSeat: seatSchema.optional(),
  /** targetDie: index into `dice`. */
  dieIndex: z.number().int().nonnegative().optional(),
  /** changeDie: the face to set when the ability allows any result. */
  face: faceSchema.optional(),
  /** healOther: Life chosen by the healer. */
  amount: z.number().int().nonnegative().optional(),
  /** Parasitic Tentacles: the Keep bought from `targetSeat`. */
  keepCardId: cardIdSchema.optional(),
  /** Made in a Lab: buy the peeked card instead of only looking. */
  buy: z.boolean().optional(),
});
export type ActivateCommand = z.infer<typeof activateCommandSchema>;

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
  activateCommandSchema,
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

/**
 * The persistent counters a Monster carries (ADR-0026). They are public state:
 * every Operator sees Poison, Shrink, and Smoke on the table. `mimic` is not a
 * counter; a Monster's copied Keep is its own public field.
 */
export const monsterTokensSchema = z.object({
  poison: z.number().int().nonnegative(),
  shrink: z.number().int().nonnegative(),
  smoke: z.number().int().nonnegative(),
});
export type MonsterTokens = z.infer<typeof monsterTokensSchema>;

/** A copied Keep: the card id and the Seat whose Monster still owns it. */
export const mimicStateSchema = z.object({
  cardId: cardIdSchema,
  seat: seatSchema,
});
export type MimicState = z.infer<typeof mimicStateSchema>;

export const monsterViewSchema = z.object({
  seat: seatSchema,
  monsterId: monsterIdSchema,
  life: z.number().int().nonnegative(),
  maxLife: z.number().int().nonnegative(),
  vp: z.number().int().nonnegative(),
  energy: z.number().int().nonnegative(),
  place: placeSchema,
  keeps: z.array(cardIdSchema),
  /** Public persistent counters; zeros when the Monster has none. */
  tokens: monsterTokensSchema,
  /** The Keep a Mimic card duplicates, or `null`. */
  mimic: mimicStateSchema.nullable(),
  eliminated: z.boolean(),
});
export type MonsterView = z.infer<typeof monsterViewSchema>;

/** An extra turn queued for a Seat (Frenzy, Freeze Time). */
export const extraTurnGrantSchema = z.object({
  seat: seatSchema,
  /** Dice thrown are reduced by this many (Freeze Time chains). */
  dicePenalty: z.number().int().nonnegative(),
});
export type ExtraTurnGrant = z.infer<typeof extraTurnGrantSchema>;

/**
 * v2.0 keeps v1's pause names: `awaitingYield` is the phase while Yield
 * Decisions are pending. v2.1 reactions will not add new public phases.
 */
export const gamePhaseSchema = z.enum(["awaitingRoll", "awaitingYield", "buying"]);
export type GamePhase = z.infer<typeof gamePhaseSchema>;

export const gameViewSchema = z.object({
  phase: gamePhaseSchema,
  firstSeat: seatSchema,
  turn: z.object({
    seat: seatSchema,
    number: z.number().int().positive(),
    /** Freeze Time's reduction for this Turn; 0 for a normal Turn. */
    dicePenalty: z.number().int().nonnegative(),
  }),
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
  /** Extra turns waiting for the current Turn to end, oldest first. */
  extraTurns: z.array(extraTurnGrantSchema),
  /** Seats protected from damage for the rest of this Turn (Wings). */
  shields: z.array(seatSchema),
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
