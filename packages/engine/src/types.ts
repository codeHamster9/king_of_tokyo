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
 * When a triggered card ability listens (ADR-0024). v2.0 authors these as data;
 * v2.1's engine resolves them.
 */
export type TriggerEvent =
  | "attack"
  | "damaged"
  | "buy"
  | "energyGain"
  | "death"
  | "endOfTurn"
  | "startOfTurn"
  | "rollPattern"
  | "otherRoll"
  | "yield"
  | "reveal";

/**
 * An optional condition narrowing a TriggerEvent. `pattern` means "the roll
 * contains at least this multiset of faces" unless `exact` is true.
 */
export type TriggerCondition =
  | { readonly kind: "pattern"; readonly faces: readonly Face[]; readonly exact?: boolean }
  | { readonly kind: "lifeLostAtLeast"; readonly amount: number }
  | { readonly kind: "fewestVp" }
  | { readonly kind: "noDamageDealt" }
  | { readonly kind: "energyAtMost"; readonly amount: number }
  | { readonly kind: "inTokyo" };

/** A typed prompt a card may create. Resolution lands in v2.1. */
export type ChoiceKind =
  | "targetMonster"
  | "targetKeep"
  | "targetDie"
  | "payEnergy"
  | "peekDeck"
  | "buyRevealed"
  | "discardKeep"
  | "confirm";

export interface EffectChoice {
  readonly kind: ChoiceKind;
  readonly optional: boolean;
}

/** Energy a Monster must pay to activate an ability. */
export interface EnergyCost {
  readonly energy: number;
}

export type TokenKind = "poison" | "shrink" | "smoke" | "mimic";

/**
 * The named specials that cannot be expressed as shared trigger data
 * (ADR-0024). The engine implements each once; content only names it.
 */
export type SpecialKind = "mimic" | "parasiticTentacles" | "itHasAChild" | "extraTurn";

export interface TriggerEffect {
  readonly type: "trigger";
  readonly on: TriggerEvent;
  readonly condition?: TriggerCondition;
  readonly choice?: EffectChoice;
  readonly effects: readonly CardEffect[];
}

export interface ActivatedEffect {
  readonly type: "activated";
  readonly timing: "anyTime" | "buying";
  readonly cost?: EnergyCost;
  readonly choice?: EffectChoice;
  /** Plot Twist is a Keep that is discarded when its ability is used. */
  readonly discardWhenUsed?: boolean;
  readonly effects: readonly CardEffect[];
}

export interface TokenEffect {
  readonly type: "token";
  readonly token: TokenKind;
  readonly amount: number;
  readonly target: "self" | "attacked";
}

export interface SpecialEffect {
  readonly type: "special";
  readonly special: SpecialKind;
  /** Extra turns only: fewer dice than the normal throw. */
  readonly dicePenalty?: number;
}

/**
 * The typed effects a Content-pack card may carry (ADR-0016, ADR-0024).
 * The engine owns this set and validates every card at load. Primitives added
 * for v2.1 are data now; v2.0 leaves them inert until their ticket lands.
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
  | { readonly type: "attacksHitAll" }
  | TriggerEffect
  | ActivatedEffect
  | TokenEffect
  | SpecialEffect
  | {
      readonly type: "damageBonus";
      readonly amount: number;
      readonly condition?: TriggerCondition;
    }
  | { readonly type: "healBonus"; readonly amount: number }
  | { readonly type: "noYieldDamage" }
  | { readonly type: "damageAttackable"; readonly amount: number }
  | { readonly type: "damageNeighbours"; readonly amount: number }
  | { readonly type: "damageAttacker"; readonly amount: number }
  | { readonly type: "damageRollHearts" }
  | {
      readonly type: "preventDamage";
      readonly scope: "turn" | "instance";
      readonly cost?: EnergyCost;
    }
  | { readonly type: "changeDie"; readonly anyResult: boolean; readonly to?: Face }
  | { readonly type: "rerollFaces"; readonly faces: readonly Face[] }
  | { readonly type: "rerollOtherDie" }
  | { readonly type: "peekDeck"; readonly count: number }
  | { readonly type: "refundKeep" }
  | { readonly type: "takeTokyo" }
  | { readonly type: "forceYield" }
  | { readonly type: "energyBank"; readonly perTurn: number }
  | { readonly type: "healOther"; readonly energyPerLife: number }
  | { readonly type: "gainVpPerEnergy"; readonly amount: number; readonly per: number }
  | { readonly type: "buyRevealed" };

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
 * The exact deck shape a pack promises. Optional so the small engine fixture
 * and the historical `base-v1` pack keep validating; a complete release pack
 * declares its counts and the loader enforces them.
 */
export interface ContentPackCounts {
  readonly monsters?: number;
  readonly cards?: number;
  readonly names?: number;
  readonly keep?: number;
  readonly discard?: number;
  /** Names printed twice; every other Card name must appear exactly once. */
  readonly doubles?: readonly string[];
}

/**
 * The content contract. The engine knows ids and rules-relevant numbers; every
 * display string stays here so names never become rules (ADR-0001).
 */
export interface ContentPack {
  readonly id: string;
  readonly monsters: readonly MonsterDefinition[];
  readonly cards: readonly CardDefinition[];
  readonly counts?: ContentPackCounts;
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
  /**
   * Energy held on a Battery Monster Keep (ADR-0016 `energyBank`). Optional so
   * v1-shaped fixtures keep compiling.
   */
  readonly energyBank?: EnergyBankState | undefined;
  readonly eliminated: boolean;
}

/** Energy loaded onto a Battery Monster Keep, matched by the bank. */
export interface EnergyBankState {
  readonly cardId: string;
  /** Energy still held on the card. */
  readonly energy: number;
  /** Energy taken off at the start of each of the owner's turns. */
  readonly perTurn: number;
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
  /**
   * Life Points the defender actually lost to that Attack, or the amount it
   * would lose by staying when Jets defers the Wound until the answer.
   */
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
  /**
   * v2: Tokyo Places vacated by a deferred Wound's elimination (Jets). Entry
   * treats them exactly like a Yield for choosing the attacker's Place.
   */
  readonly yieldVacated?: readonly Place[];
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
  | {
      readonly type: "buy";
      readonly seat?: number;
      readonly slot: number;
      /**
       * Battery Monster only: Energy to load from the reserve onto the card.
       * The bank matches it. Omitted means 0.
       */
      readonly energy?: number;
    }
  | { readonly type: "sweep"; readonly seat?: number };
