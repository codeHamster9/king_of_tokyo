import { describe, expect, it } from "vitest";
import type { Face } from "../src/index.js";
import { step } from "../src/index.js";
import { monster, newGame, pack, scriptedRng, six } from "./helpers.js";

function roll(game: ReturnType<typeof newGame>, faces: Face[], seat = game.turn.seat) {
  return step(game, { type: "roll", seat, reroll: [] }, pack, scriptedRng(...faces));
}

describe("dice", () => {
  it("has the six base faces and starts with no dice thrown", () => {
    const game = newGame();
    expect(game.dice).toEqual([]);
    expect(game.rollsUsed).toBe(0);
    expect(game.phase).toBe("awaitingRoll");

    const rolled = roll(game, six("1", "2", "3", "heart", "energy", "smash"));
    expect(rolled.dice).toEqual(["1", "2", "3", "heart", "energy", "smash"]);
    expect(rolled.rollsUsed).toBe(1);
  });

  it("throws only the named dice on a reroll", () => {
    let game = roll(newGame(), six("1", "1", "1", "1", "1", "1"));
    game = step(
      game,
      { type: "roll", seat: 0, reroll: [1, 4] },
      pack,
      scriptedRng("smash", "heart"),
    );
    expect(game.dice).toEqual(["1", "smash", "1", "1", "heart", "1"]);
    expect(game.rollsUsed).toBe(2);
  });

  it("allows a third throw", () => {
    let game = roll(newGame(), six("1", "1", "1", "1", "1", "1"));
    game = step(game, { type: "roll", seat: 0, reroll: [0] }, pack, scriptedRng("2"));
    game = step(game, { type: "roll", seat: 0, reroll: [0] }, pack, scriptedRng("3"));
    expect(game.dice[0]).toBe("3");
    expect(game.rollsUsed).toBe(3);
  });

  it("rejects a fourth throw and leaves the Game untouched", () => {
    let game = roll(newGame(), six("1", "1", "1", "1", "1", "1"));
    game = step(game, { type: "roll", seat: 0, reroll: [0] }, pack, scriptedRng("2"));
    game = step(game, { type: "roll", seat: 0, reroll: [0] }, pack, scriptedRng("3"));
    const before = game;
    const after = step(game, { type: "roll", seat: 0, reroll: [0] }, pack, scriptedRng("smash"));
    expect(after).toEqual(before);
  });

  it("requires an empty reroll on the first throw", () => {
    const game = newGame();
    const after = step(game, { type: "roll", seat: 0, reroll: [0] }, pack, scriptedRng("1"));
    expect(after).toEqual(game);
  });

  it("requires a non-empty reroll after the first throw", () => {
    const game = roll(newGame(), six("1", "1", "1", "1", "1", "1"));
    const after = step(game, { type: "roll", seat: 0, reroll: [] }, pack, scriptedRng("smash"));
    expect(after).toEqual(game);
  });

  it("requires a distinct reroll set", () => {
    const game = roll(newGame(), six("1", "1", "1", "1", "1", "1"));
    const after = step(game, { type: "roll", seat: 0, reroll: [2, 2] }, pack, scriptedRng("smash"));
    expect(after).toEqual(game);
  });

  it("requires reroll indices inside the current dice", () => {
    const game = roll(newGame(), six("1", "1", "1", "1", "1", "1"));
    for (const bad of [[-1], [6], [1.5]]) {
      const after = step(
        game,
        { type: "roll", seat: 0, reroll: bad as number[] },
        pack,
        scriptedRng("smash"),
      );
      expect(after).toEqual(game);
    }
  });

  it("rejects a roll from another Seat and outside awaitingRoll", () => {
    const game = newGame();
    expect(step(game, { type: "roll", seat: 1, reroll: [] }, pack, scriptedRng())).toEqual(game);

    let buying = roll(game, six("1", "1", "1", "1", "1", "1"));
    buying = step(buying, { type: "commitRoll", seat: 0 }, pack, scriptedRng());
    expect(buying.phase).toBe("buying");
    expect(step(buying, { type: "roll", seat: 0, reroll: [] }, pack, scriptedRng())).toEqual(
      buying,
    );
  });

  it("accepts a Command without a Seat after server authorization", () => {
    const game = newGame();
    const rolled = step(
      game,
      { type: "roll", reroll: [] },
      pack,
      scriptedRng(...six("1", "1", "1", "1", "1", "1")),
    );
    expect(rolled.rollsUsed).toBe(1);
    expect(step(rolled, { type: "commitRoll" }, pack, scriptedRng()).phase).toBe("buying");
  });

  it("keeps rolls deterministic for a seeded RNG", () => {
    const game = newGame();
    const a = roll(game, six("smash", "heart", "3", "2", "1", "energy"));
    const b = roll(game, six("smash", "heart", "3", "2", "1", "energy"));
    expect(a).toEqual(b);
    expect(monster(a, 0).vp).toBe(0);
  });
});
