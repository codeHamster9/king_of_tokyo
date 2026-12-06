import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type {
  CardDefinition,
  Command,
  ContentPack,
  DecisionAnswer,
  GameState,
} from "../src/index.js";
import { createGame, createSeededRng, step } from "../src/index.js";
import { MONSTER_IDS, pack, seats } from "./helpers.js";

/** Synthetic cards that exercise every v2.1 trigger family. */
const TRIGGER_CARDS: readonly CardDefinition[] = [
  {
    id: "fx.alpha",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "attack", effects: [{ type: "gainVp", amount: 1 }] }],
  },
  {
    id: "fx.friend",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "energyGain", effects: [{ type: "gainEnergy", amount: 1 }] }],
  },
  {
    id: "fx.acid",
    cost: 1,
    kind: "keep",
    effects: [
      { type: "trigger", on: "startOfTurn", effects: [{ type: "damageAttackable", amount: 1 }] },
    ],
  },
  {
    id: "fx.urbavore",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "startOfTurn",
        condition: { kind: "inTokyo" },
        effects: [{ type: "gainVp", amount: 1 }],
      },
    ],
  },
  {
    id: "fx.hurt",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "damaged",
        condition: { kind: "lifeLostAtLeast", amount: 1 },
        effects: [{ type: "gainEnergy", amount: 1 }],
      },
    ],
  },
  {
    id: "fx.death",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "death", effects: [{ type: "gainVp", amount: 3 }] }],
  },
  {
    id: "fx.gourmet",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "rollPattern",
        condition: { kind: "pattern", faces: ["1", "1", "1"] },
        effects: [{ type: "gainVp", amount: 2 }],
      },
    ],
  },
  {
    id: "fx.omnivore",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "rollPattern",
        condition: { kind: "pattern", faces: ["1", "2", "3"] },
        choice: { kind: "confirm", optional: true },
        effects: [{ type: "gainVp", amount: 2 }],
      },
    ],
  },
  {
    id: "fx.freeze",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "rollPattern",
        condition: { kind: "pattern", faces: ["1", "1", "1"] },
        effects: [{ type: "special", special: "extraTurn", dicePenalty: 1 }],
      },
    ],
  },
  {
    id: "fx.probe",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "otherRoll",
        choice: { kind: "targetDie", optional: true },
        effects: [{ type: "rerollOtherDie" }],
      },
    ],
  },
  {
    id: "fx.metamorph",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "endOfTurn",
        choice: { kind: "discardKeep", optional: true },
        effects: [{ type: "refundKeep" }],
      },
    ],
  },
  {
    id: "fx.yield",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "yield", effects: [{ type: "damageAttacker", amount: 1 }] }],
  },
  {
    id: "fx.poison",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "attack",
        effects: [{ type: "token", token: "poison", amount: 1, target: "attacked" }],
      },
    ],
  },
  {
    id: "fx.shrink",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "attack",
        effects: [{ type: "token", token: "shrink", amount: 1, target: "attacked" }],
      },
    ],
  },
  {
    id: "fx.smoke",
    cost: 1,
    kind: "keep",
    effects: [{ type: "token", token: "smoke", amount: 3, target: "self" }],
  },
  {
    id: "fx.mimic",
    cost: 1,
    kind: "keep",
    effects: [{ type: "special", special: "mimic" }],
  },
  {
    id: "fx.child",
    cost: 1,
    kind: "keep",
    effects: [{ type: "special", special: "itHasAChild" }],
  },
  {
    id: "fx.frenzy",
    cost: 1,
    kind: "discard",
    effects: [{ type: "special", special: "extraTurn" }],
  },
  {
    id: "fx.reveal",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "reveal",
        choice: { kind: "buyRevealed", optional: true },
        effects: [{ type: "buyRevealed" }],
      },
    ],
  },
  {
    id: "fx.herd",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        choice: { kind: "targetDie", optional: false },
        oncePerTurn: true,
        effects: [{ type: "changeDie", anyResult: false, to: "1" }],
      },
    ],
  },
  {
    id: "fx.stretch",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        cost: { energy: 2 },
        choice: { kind: "targetDie", optional: false },
        effects: [{ type: "changeDie", anyResult: true }],
      },
    ],
  },
  {
    id: "fx.vp",
    cost: 1,
    kind: "discard",
    effects: [{ type: "gainVp", amount: 1 }],
  },
  {
    id: "fx.heal",
    cost: 1,
    kind: "discard",
    effects: [{ type: "heal", amount: 2 }],
  },
];

const triggerPack: ContentPack = {
  id: "property-triggers",
  monsters: pack.monsters,
  cards: TRIGGER_CARDS,
};

function answerFor(game: GameState, index: number): DecisionAnswer | undefined {
  const decision = (game.pendingDecisions ?? [])[0];
  if (decision === undefined) {
    return undefined;
  }
  switch (decision.kind) {
    case "choice":
      switch (decision.payload.choice) {
        case "targetDie":
          return game.dice.length === 0
            ? undefined
            : { dieIndex: index % game.dice.length, face: "smash" };
        case "targetMonster": {
          const option = decision.payload.options[0];
          return option === undefined ? undefined : { seat: Number(option), amount: 1 };
        }
        case "buyRevealed": {
          const cardId = decision.payload.options[0];
          return cardId === undefined ? undefined : { cardId };
        }
        case "discardKeep": {
          const cardId = decision.payload.options[0];
          return cardId === undefined ? undefined : { cardIds: [cardId] };
        }
        default:
          return undefined;
      }
    case "mimic": {
      const option = decision.payload.options[index % Math.max(1, decision.payload.options.length)];
      return option === undefined ? undefined : { cardId: option };
    }
    case "extraTurn":
    case "reaction":
      return undefined;
  }
}

function commandFor(game: GameState, index: number, packForGame: ContentPack): Command | null {
  const pending = game.pendingDecisions ?? [];
  if (pending.length > 0) {
    const decision = pending[index % pending.length];
    if (decision === undefined) {
      return null;
    }
    const answer = answerFor(game, index);
    return {
      type: "answerDecision",
      seat: decision.seat,
      decisionId: decision.id,
      response: index % 3 === 0 ? "pass" : "accept",
      ...(answer === undefined ? {} : { answer }),
    };
  }

  switch (game.phase) {
    case "awaitingRoll": {
      if (game.rollsUsed === 0) {
        return index % 7 === 0
          ? { type: "commitRoll", seat: game.turn.seat }
          : { type: "roll", seat: game.turn.seat, reroll: [] };
      }
      if (index % 9 === 0) {
        // Exercise an activated card when one is legal.
        const keep = game.monsters.find((monster) => monster.seat === game.turn.seat)?.keeps[0];
        if (keep !== undefined && game.dice.length > 0) {
          return {
            type: "activate",
            seat: game.turn.seat,
            cardId: keep,
            dieIndex: index % game.dice.length,
            face: "smash",
          };
        }
      }
      if (game.rollsUsed >= 4 || index % 4 === 0) {
        return { type: "commitRoll", seat: game.turn.seat };
      }
      if (index % 11 === 0) {
        return { type: "roll", seat: game.turn.seat, reroll: [0, 0] };
      }
      const size = game.dice.length;
      if (size === 0) {
        return { type: "roll", seat: game.turn.seat, reroll: [] };
      }
      return {
        type: "roll",
        seat: game.turn.seat,
        reroll: [index % size, (index + 2) % size],
      };
    }
    case "awaitingYield": {
      const first = (game.decisions ?? [])[0];
      if (first === undefined) {
        return null;
      }
      return {
        type: "answerDecision",
        seat: first.seat,
        decisionId: first.id,
        response: index % 3 === 0 ? "leave" : "stay",
      };
    }
    case "buying": {
      const slot = game.shop.findIndex((card) => card !== null);
      if (index % 3 === 0 && slot >= 0) {
        return { type: "buy", seat: game.turn.seat, slot };
      }
      if (index % 11 === 0) {
        return { type: "sweep", seat: game.turn.seat };
      }
      const keep = game.monsters.find((monster) => monster.seat === game.turn.seat)?.keeps[0];
      if (packForGame.cards.some((card) => card.id === keep) && index % 13 === 0) {
        const target = game.monsters.find(
          (monster) =>
            !monster.eliminated && monster.seat !== game.turn.seat && monster.keeps.length > 0,
        );
        const targetKeep = target?.keeps[0];
        if (target !== undefined && targetKeep !== undefined && keep !== undefined) {
          return {
            type: "activate",
            seat: game.turn.seat,
            cardId: keep,
            targetSeat: target.seat,
            keepCardId: targetKeep,
          };
        }
      }
      return { type: "endTurn", seat: game.turn.seat };
    }
    case "ended":
      return null;
  }
}

function playWith(seed: number, count: number, steps: number, contentPack: ContentPack): GameState {
  let game = createGame(seats(...MONSTER_IDS.slice(0, count)), contentPack, createSeededRng(seed));
  const rng = createSeededRng(seed ^ 0x5f3759df);
  for (let index = 0; index < steps; index += 1) {
    const command = commandFor(game, index, contentPack);
    if (command === null) {
      break;
    }
    game = step(game, command, contentPack, rng);
    assertInvariants(game, contentPack);
  }
  return game;
}

function play(seed: number, count: number, steps: number): GameState {
  return playWith(seed, count, steps, pack);
}

/**
 * Plays the trigger pack while answering every v2.1 pause with its documented
 * default. A pause must never deadlock: the default removes it, the
 * continuation resumes, and the invariants still hold.
 */
function playWithDefaults(seed: number, count: number, steps: number): GameState {
  let game = createGame(seats(...MONSTER_IDS.slice(0, count)), triggerPack, createSeededRng(seed));
  const rng = createSeededRng(seed ^ 0x5f3759df);
  for (let index = 0; index < steps; index += 1) {
    const decision = (game.pendingDecisions ?? [])[0];
    if (decision !== undefined) {
      expect(decision.responses).toContain(decision.default);
      game = step(
        game,
        {
          type: "answerDecision",
          seat: decision.seat,
          decisionId: decision.id,
          response: decision.default,
        },
        triggerPack,
        rng,
      );
      expect(game.pendingDecisions?.some((candidate) => candidate.id === decision.id)).toBe(false);
      assertInvariants(game, triggerPack);
      continue;
    }
    const command = commandFor(game, index, triggerPack);
    if (command === null) {
      break;
    }
    game = step(game, command, triggerPack, rng);
    assertInvariants(game, triggerPack);
  }
  return game;
}

export function assertInvariants(game: GameState, contentPack: ContentPack = pack): void {
  expect(game.monsters.length).toBeGreaterThanOrEqual(2);
  expect(game.monsters.length).toBeLessThanOrEqual(6);

  for (const monster of game.monsters) {
    expect(monster.life).toBeGreaterThanOrEqual(0);
    expect(monster.life).toBeLessThanOrEqual(monster.maxLife);
    expect(monster.vp).toBeGreaterThanOrEqual(0);
    expect(monster.energy).toBeGreaterThanOrEqual(0);
    if (monster.eliminated) {
      expect(monster.life).toBe(0);
      expect(monster.place).toBe("outside");
      expect(monster.keeps).toEqual([]);
    }
    if (monster.tokens !== undefined) {
      expect(monster.tokens.poison).toBeGreaterThanOrEqual(0);
      expect(monster.tokens.shrink).toBeGreaterThanOrEqual(0);
      expect(monster.tokens.smoke).toBeGreaterThanOrEqual(0);
    }
  }

  // A crowned Game has no acting Monster; its `turn` is a frozen leftover.
  if (game.result === null) {
    const current = game.monsters.find((monster) => monster.seat === game.turn.seat);
    expect(current).toBeDefined();
    expect(current?.eliminated).toBe(false);
  }

  expect(game.dice.length).toBeLessThanOrEqual(8);
  expect(game.rollsUsed).toBeGreaterThanOrEqual(0);
  expect(game.rollsUsed).toBeLessThanOrEqual(8);

  if (game.phase === "awaitingYield") {
    expect(game.prompt !== null || (game.pendingDecisions ?? []).length > 0).toBe(true);
  } else {
    expect(game.prompt).toBeNull();
  }
  if (game.prompt !== null) {
    const defender = game.monsters.find((monster) => monster.seat === game.prompt?.seat);
    expect(defender).toBeDefined();
    expect(defender?.place === "city" || defender?.place === "bay").toBe(true);
    expect(defender?.eliminated).toBe(false);
  }

  const living = game.monsters.filter((monster) => !monster.eliminated);
  const decisions = game.decisions ?? [];
  // A Bay defender wounded before the table shrank answers in the Bay; the
  // closer runs after that Yield set, before entry (ADR-0025).
  const bayYieldPending = decisions.some((decision) => decision.place === "bay");
  if (living.length <= 4 && !bayYieldPending) {
    expect(living.every((monster) => monster.place !== "bay")).toBe(true);
  }
  if (decisions.length > 0) {
    expect(game.phase).toBe("awaitingYield");
    expect(game.prompt?.id).toBe(decisions[0]?.id);
    for (const decision of decisions) {
      const defender = game.monsters.find((monster) => monster.seat === decision.seat);
      expect(defender?.eliminated).toBe(false);
      expect(defender?.place === "city" || defender?.place === "bay").toBe(true);
    }
  }

  const pending = game.pendingDecisions ?? [];
  for (const decision of pending) {
    const owner = game.monsters.find((monster) => monster.seat === decision.seat);
    expect(owner?.eliminated).toBe(false);
    expect(decision.responses).toContain(decision.default);
  }
  // A pause must always carry the continuation that resumes the Game.
  if (pending.length > 0) {
    expect((game.resume ?? []).length).toBeGreaterThan(0);
    expect(game.phase).toBe("awaitingYield");
  }
  for (const grant of game.extraTurns ?? []) {
    const owner = game.monsters.find((monster) => monster.seat === grant.seat);
    expect(owner?.eliminated).toBe(false);
    expect(grant.dicePenalty).toBeGreaterThanOrEqual(0);
  }

  if (game.result === null) {
    expect(game.phase).not.toBe("ended");
  } else {
    expect(game.phase).toBe("ended");
    expect(game.result.standings).toHaveLength(game.monsters.length);
    expect(pending).toEqual([]);
    expect(game.resume ?? []).toEqual([]);
    expect(game.extraTurns ?? []).toEqual([]);
  }

  const shopCards = game.shop.filter((card) => card !== null).length;
  expect(game.shop).toHaveLength(3);
  const kept = game.monsters.reduce((count, monster) => count + monster.keeps.length, 0);
  expect(game.deck.length + shopCards + game.discard.length + kept).toBe(contentPack.cards.length);
}

describe("Game invariants", () => {
  it("holds after every legal or illegal Command in a long Game", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        fc.integer({ min: 2, max: 6 }),
        fc.integer({ min: 1, max: 60 }),
        (seed, count, steps) => {
          play(seed, count, steps);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("holds with triggers, tokens, extra turns, and revival in play", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        fc.integer({ min: 2, max: 6 }),
        fc.integer({ min: 1, max: 90 }),
        (seed, count, steps) => {
          playWith(seed, count, steps, triggerPack);
        },
      ),
      { numRuns: 60 },
    );
  });

  it("resumes every v2.1 pause by applying its documented default", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        fc.integer({ min: 2, max: 6 }),
        fc.integer({ min: 1, max: 120 }),
        (seed, count, steps) => {
          playWithDefaults(seed, count, steps);
        },
      ),
      { numRuns: 60 },
    );
  });

  it("never lets a Prompt Seat leave Tokyo before answering", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 - 1 }), (seed) => {
        let game = createGame(seats(...MONSTER_IDS.slice(0, 3)), pack, createSeededRng(seed));
        const rng = createSeededRng(seed + 1);
        for (let index = 0; index < 80; index += 1) {
          const command = commandFor(game, index, pack);
          if (command === null) {
            break;
          }
          game = step(game, command, pack, rng);
          if (game.phase === "awaitingYield" && game.prompt !== null) {
            const defender = game.monsters.find((monster) => monster.seat === game.prompt?.seat);
            expect(defender?.place).not.toBe("outside");
          }
          assertInvariants(game);
          if (game.phase === "ended") {
            break;
          }
        }
      }),
      { numRuns: 30 },
    );
  });
});

describe("Determinism", () => {
  it("produces an identical Game from the same seed and the same Commands", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        fc.integer({ min: 2, max: 6 }),
        (seed, count) => {
          const first = play(seed, count, 60);
          const second = play(seed, count, 60);
          expect(second).toEqual(first);
        },
      ),
      { numRuns: 25 },
    );
  });

  it("is deterministic with the trigger deck too", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        fc.integer({ min: 2, max: 6 }),
        (seed, count) => {
          const first = playWith(seed, count, 80, triggerPack);
          const second = playWith(seed, count, 80, triggerPack);
          expect(second).toEqual(first);
        },
      ),
      { numRuns: 20 },
    );
  });

  it("is stable across separate seeded RNG instances", () => {
    const first = createSeededRng(1234);
    const second = createSeededRng(1234);
    const firstValues = Array.from({ length: 100 }, () => first.nextInt(6));
    const secondValues = Array.from({ length: 100 }, () => second.nextInt(6));
    expect(secondValues).toEqual(firstValues);
    expect(new Set(firstValues).size).toBeGreaterThan(1);
  });
});
