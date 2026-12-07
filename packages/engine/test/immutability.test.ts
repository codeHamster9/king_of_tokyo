import { describe, expect, it } from "vitest";
import type { Command, GameState } from "../src/index.js";
import { createGame, createSeededRng, step } from "../src/index.js";
import { MONSTER_IDS, newGame, pack, seats } from "./helpers.js";

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

describe("Immutability", () => {
  it("never mutates the input Game", () => {
    const game = deepFreeze(newGame(3));
    const snapshot = structuredClone(game);

    const rolled = step(game, { type: "roll", seat: 0, reroll: [] }, pack, createSeededRng(7));
    expect(rolled).not.toBe(game);
    expect(game).toEqual(snapshot);

    const committed = step(rolled, { type: "commitRoll", seat: 0 }, pack, createSeededRng(8));
    expect(committed).not.toBe(rolled);
    expect(game).toEqual(snapshot);
  });

  it("never mutates the Content pack", () => {
    const before = structuredClone(pack);
    const game = deepFreeze(
      createGame(seats(...MONSTER_IDS.slice(0, 2)), pack, createSeededRng(3)),
    );
    step(game, { type: "roll", seat: game.turn.seat, reroll: [] }, pack, createSeededRng(4));
    expect(pack).toEqual(before);
  });

  it("returns the same Game for an illegal Command", () => {
    const game = newGame();
    expect(step(game, { type: "endTurn", seat: 0 }, pack, createSeededRng(1))).toBe(game);
    expect(step(game, { type: "commitRoll", seat: 0 }, pack, createSeededRng(1))).toBe(game);
    expect(step(game, { type: "roll", seat: 1, reroll: [] }, pack, createSeededRng(1))).toBe(game);
    const malformed = { type: "resolveFace", seat: 0, face: "smash" } as unknown as Command;
    expect(step(game, malformed, pack, createSeededRng(1))).toBe(game);
  });
});

describe("Seat order", () => {
  it("chooses a random first Seat across seeds, not always Seat 0", () => {
    const firstSeats = new Set<number>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const game: GameState = createGame(
        seats(...MONSTER_IDS.slice(0, 4)),
        pack,
        createSeededRng(seed),
      );
      firstSeats.add(game.firstSeat);
      expect(game.turn.seat).toBe(game.firstSeat);
    }
    expect(firstSeats.size).toBeGreaterThan(1);
  });
});
