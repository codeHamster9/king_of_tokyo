import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Command, GameState } from "../src/index.js";
import { createGame, createSeededRng, step } from "../src/index.js";
import { MONSTER_IDS, pack, seats } from "./helpers.js";

function commandFor(game: GameState, index: number): Command | null {
  switch (game.phase) {
    case "awaitingRoll": {
      if (game.rollsUsed === 0) {
        return index % 7 === 0
          ? { type: "commitRoll", seat: game.turn.seat }
          : { type: "roll", seat: game.turn.seat, reroll: [] };
      }
      if (game.rollsUsed >= 3 || index % 4 === 0) {
        return { type: "commitRoll", seat: game.turn.seat };
      }
      if (index % 11 === 0) {
        return { type: "roll", seat: game.turn.seat, reroll: [0, 0] };
      }
      if (index % 13 === 0) {
        return { type: "roll", seat: game.turn.seat, reroll: [] };
      }
      return {
        type: "roll",
        seat: game.turn.seat,
        reroll: [index % 6, (index + 2) % 6],
      };
    }
    case "awaitingYield": {
      if (game.prompt === null) {
        return null;
      }
      return {
        type: "answerPrompt",
        seat: game.prompt.seat,
        promptId: game.prompt.id,
        choice: index % 3 === 0 ? "leave" : "stay",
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
      return { type: "endTurn", seat: game.turn.seat };
    }
    case "ended":
      return null;
  }
}

function play(seed: number, count: number, steps: number): GameState {
  let game = createGame(seats(...MONSTER_IDS.slice(0, count)), pack, createSeededRng(seed));
  const rng = createSeededRng(seed ^ 0x5f3759df);
  for (let index = 0; index < steps; index += 1) {
    const command = commandFor(game, index);
    if (command === null) {
      break;
    }
    game = step(game, command, pack, rng);
    assertInvariants(game);
  }
  return game;
}

export function assertInvariants(game: GameState): void {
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
  }

  const current = game.monsters.find((monster) => monster.seat === game.turn.seat);
  expect(current).toBeDefined();
  expect(current?.eliminated).toBe(false);

  expect(game.dice.length === 0 || game.dice.length === 6).toBe(true);
  expect(game.rollsUsed).toBeGreaterThanOrEqual(0);
  expect(game.rollsUsed).toBeLessThanOrEqual(3);

  if (game.phase === "awaitingYield") {
    expect(game.prompt).not.toBeNull();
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
  if (living.length <= 4) {
    expect(living.every((monster) => monster.place !== "bay")).toBe(true);
  }
  const decisions = game.decisions ?? [];
  if (decisions.length > 0) {
    expect(game.phase).toBe("awaitingYield");
    expect(game.prompt?.id).toBe(decisions[0]?.id);
    for (const decision of decisions) {
      const defender = game.monsters.find((monster) => monster.seat === decision.seat);
      expect(defender?.eliminated).toBe(false);
      expect(defender?.place === "city" || defender?.place === "bay").toBe(true);
    }
  }

  if (game.result === null) {
    expect(game.phase).not.toBe("ended");
  } else {
    expect(game.phase).toBe("ended");
    expect(game.result.standings).toHaveLength(game.monsters.length);
  }

  const shopCards = game.shop.filter((card) => card !== null).length;
  expect(game.shop).toHaveLength(3);
  const kept = game.monsters.reduce((count, monster) => count + monster.keeps.length, 0);
  expect(game.deck.length + shopCards + game.discard.length + kept).toBe(pack.cards.length);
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

  it("never lets a Prompt Seat leave Tokyo before answering", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 - 1 }), (seed) => {
        let game = createGame(seats(...MONSTER_IDS.slice(0, 3)), pack, createSeededRng(seed));
        const rng = createSeededRng(seed + 1);
        for (let index = 0; index < 80; index += 1) {
          const command = commandFor(game, index);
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

  it("is stable across separate seeded RNG instances", () => {
    const first = createSeededRng(1234);
    const second = createSeededRng(1234);
    const firstValues = Array.from({ length: 100 }, () => first.nextInt(6));
    const secondValues = Array.from({ length: 100 }, () => second.nextInt(6));
    expect(secondValues).toEqual(firstValues);
    expect(new Set(firstValues).size).toBeGreaterThan(1);
  });
});
