/** A die face. The base game has exactly these six. */
export type Face = "1" | "2" | "3" | "heart" | "energy" | "smash";

/**
 * Where a Monster stands. v1 never uses Bay, but Smash, entry, and Yield are
 * written in terms of Place so a 5–6 Seat Game is not a rewrite (ADR-0006).
 */
export type Place = "outside" | "city" | "bay";

/** The step of a Turn. `ended` is terminal: the Game has a result. */
export type Phase = "awaitingRoll" | "awaitingYield" | "buying" | "ended";

export type CardKind = "keep" | "discard";

/**
 * The typed effects a Content-pack card may carry (ADR-0016). The engine owns
 * this set; a card that needs a primitive not listed here is not in v1.
 */
export type CardEffect =
  | { readonly type: "gainVp"; readonly amount: number }
  | { readonly type: "heal"; readonly amount: number }
  | { readonly type: "damageSelf"; readonly amount: number }
  | { readonly type: "damageAllOthers"; readonly amount: number }
  | { readonly type: "othersLoseVp"; readonly amount: number }
  | { readonly type: "othersLoseHalfEnergy" }
  | { readonly type: "gainEnergy"; readonly amount: number }
  | { readonly type: "maxLife"; readonly amount: number }
  | { readonly type: "diceCount"; readonly amount: number }
  | { readonly type: "rerolls"; readonly amount: number }
  | { readonly type: "costDelta"; readonly amount: number }
  | { readonly type: "damageReduction"; readonly amount: number }
  | { readonly type: "attacksHitAll" };

export interface MonsterDefinition {
  readonly id: string;
  readonly baseLife: number;
  /** Display-only; the engine never reads these. */
  readonly name?: string;
  readonly art?: string;
}

export interface CardDefinition {
  readonly id: string;
  readonly cost: number;
  readonly kind: CardKind;
  readonly effects: readonly CardEffect[];
  /** Display-only; the engine never parses card text. */
  readonly name?: string;
  readonly text?: string;
  readonly art?: string;
}

/**
 * The content contract. The engine knows ids and rules-relevant numbers; every
 * display string stays here so names never become rules (ADR-0001).
 */
export interface ContentPack {
  readonly id: string;
  readonly monsters: readonly MonsterDefinition[];
  readonly cards: readonly CardDefinition[];
}

/** Injectable randomness. Production supplies a crypto-backed RNG; tests seed one. */
export interface Rng {
  /** Uniform integer in `[0, maxExclusive)`. */
  nextInt(maxExclusive: number): number;
}

export interface GameSeat {
  readonly seat: number;
  readonly monsterId: string;
}

export interface MonsterState {
  readonly seat: number;
  readonly monsterId: string;
  readonly life: number;
  readonly maxLife: number;
  readonly vp: number;
  readonly energy: number;
  readonly place: Place;
  /** Card ids in acquisition order. */
  readonly keeps: readonly string[];
  readonly eliminated: boolean;
}

export interface TurnState {
  readonly seat: number;
  /** One-based count of Turns played in this Game. */
  readonly number: number;
}

export type YieldResponse = "stay" | "leave";

export interface YieldPrompt {
  readonly id: string;
  readonly seat: number;
  readonly kind: "yield";
  /** The raw Smash/Attack size that caused the Wound. */
  readonly attack: number;
  /** Life Points the defender actually lost to that Attack. */
  readonly wounds: number;
}

/**
 * A pending v2 Decision (ADR-0023). v2.0 knows only Yield; the protocol adds
 * the deadline and response set, and this payload names the defended Place.
 */
export interface YieldDecision extends YieldPrompt {
  /** The Tokyo Place the defender holds: City or Bay. */
  readonly place: "city" | "bay";
}

export type Decision = YieldDecision;

export interface Standing {
  readonly seat: number;
  readonly monsterId: string;
  readonly vp: number;
  readonly life: number;
  readonly eliminated: boolean;
}

export interface GameResult {
  /** `null` only when every Monster was eliminated at once. */
  readonly winnerSeat: number | null;
  readonly standings: readonly Standing[];
}

/**
 * The whole Game. Immutable: `step` returns a new value and never mutates its
 * input. The deck order lives here and never leaves the server.
 */
export interface GameState {
  readonly contentPack: string;
  /** By Seat, clockwise. Eliminated Monsters stay for the result. */
  readonly monsters: readonly MonsterState[];
  readonly firstSeat: number;
  readonly turn: TurnState;
  readonly phase: Phase;
  /** Empty before the first throw; then one face per die. */
  readonly dice: readonly Face[];
  readonly rollsUsed: number;
  /** v1 has at most one Prompt, always a Yield, in a 2–4 player Game. */
  readonly prompt: YieldPrompt | null;
  /**
   * v2: every pending Decision in clockwise order from the attacker. Several
   * may coexist (City and Bay Yields). Always written by the engine; optional
   * in the type only so v1-shaped fixtures keep compiling. Treat as `?? []`.
   */
  readonly decisions?: readonly Decision[];
  /**
   * v2: Seats that chose leave in the current Yield batch. Choices collect
   * until the last Decision answers, then the batch resolves as a set.
   */
  readonly yieldLeaves?: readonly number[];
  /** Three slots; `null` when the deck is empty. */
  readonly shop: readonly (string | null)[];
  readonly deck: readonly string[];
  readonly discard: readonly string[];
  readonly result: GameResult | null;
  /** Seats in the order they were eliminated; the standings reverse it. */
  readonly eliminations: readonly number[];
}

/**
 * Engine Commands. The server resolves identity from its token and authorizes
 * the Seat before `step`; when a Command carries `seat`, the engine checks it
 * too, and an omitted Seat means "the Seat the Game is waiting on".
 */
export type Command =
  | { readonly type: "roll"; readonly seat?: number; readonly reroll: readonly number[] }
  | { readonly type: "commitRoll"; readonly seat?: number }
  | {
      readonly type: "answerPrompt";
      readonly seat?: number;
      readonly promptId: string;
      readonly choice: "stay" | "leave";
    }
  | {
      readonly type: "answerDecision";
      readonly seat?: number;
      readonly decisionId: string;
      readonly response: YieldResponse;
    }
  | { readonly type: "endTurn"; readonly seat?: number }
  | { readonly type: "buy"; readonly seat?: number; readonly slot: number }
  | { readonly type: "sweep"; readonly seat?: number };
