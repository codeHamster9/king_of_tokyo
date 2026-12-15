import { describe, expect, it } from "vitest";
import type { Face, GameState } from "../src/index.js";
import { eliminateMonster, step } from "../src/index.js";
import { monster, newGame, pack, scriptedRng, six, withMonster } from "./helpers.js";

function roll(game: GameState, faces: readonly Face[]) {
  return step(
    game,
    { type: "roll", seat: game.turn.seat, reroll: [] },
    pack,
    scriptedRng(...six(...faces)),
  );
}

function commit(game: GameState) {
  return step(game, { type: "commitRoll", seat: game.turn.seat }, pack, scriptedRng());
}

function answer(game: GameState, seat: number, response: "stay" | "leave") {
  const decision = game.decisions?.find((candidate) => candidate.seat === seat);
  if (decision === undefined) {
    throw new Error(`no Decision for seat ${seat}`);
  }
  return step(
    game,
    { type: "answerDecision", seat, decisionId: decision.id, response },
    pack,
    scriptedRng(),
  );
}

/** Five players: seat 0 attacks from Outside, seats 1 and 2 hold City and Bay. */
function fiveWithTokyo(): GameState {
  const game = withMonster(newGame(5), 1, { place: "city" });
  return withMonster(game, 2, { place: "bay" });
}

describe("Tokyo Bay at 5–6 players", () => {
  it("offers City and Bay defenders independent Decisions after one Outside Attack", () => {
    let game = fiveWithTokyo();
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));

    expect(monster(game, 1).life).toBe(9);
    expect(monster(game, 2).life).toBe(9);
    expect(game.phase).toBe("awaitingYield");
    expect(game.decisions?.map((decision) => decision.seat)).toEqual([1, 2]);
    expect(game.decisions?.map((decision) => decision.place)).toEqual(["city", "bay"]);
    expect(game.decisions?.every((decision) => decision.kind === "yield")).toBe(true);
    // v1 projection: the first pending Decision, so the old server path still works.
    expect(game.prompt?.seat).toBe(1);
    expect(game.prompt?.id).toBe(game.decisions?.[0]?.id);
  });

  it("keeps the batch open after one answer and projects the remaining Decision", () => {
    let game = fiveWithTokyo();
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));
    game = answer(game, 2, "stay");

    expect(game.phase).toBe("awaitingYield");
    expect(game.decisions?.map((decision) => decision.seat)).toEqual([1]);
    expect(game.prompt?.seat).toBe(1);
    expect(monster(game, 2).place).toBe("bay");
    expect(monster(game, 0).place).toBe("outside");

    game = answer(game, 1, "stay");
    expect(game.phase).toBe("buying");
    expect(game.decisions).toEqual([]);
    expect(game.prompt).toBeNull();
  });

  it("enters City when both defenders leave, in either answer order", () => {
    const first = answer(answer(attackFive(), 1, "leave"), 2, "leave");
    const second = answer(answer(attackFive(), 2, "leave"), 1, "leave");

    for (const game of [first, second]) {
      expect(monster(game, 0).place).toBe("city");
      expect(monster(game, 0).vp).toBe(1);
      expect(monster(game, 1).place).toBe("outside");
      expect(monster(game, 2).place).toBe("outside");
      expect(game.phase).toBe("buying");
      expect(game.decisions).toEqual([]);
    }
  });

  it("enters the vacated Bay when only the Bay defender leaves", () => {
    let game = answer(attackFive(), 2, "leave");
    game = answer(game, 1, "stay");

    expect(monster(game, 0).place).toBe("bay");
    expect(monster(game, 0).vp).toBe(1);
    expect(monster(game, 1).place).toBe("city");
    expect(monster(game, 2).place).toBe("outside");
  });

  it("enters the vacated City when only the City defender leaves", () => {
    let game = answer(attackFive(), 1, "leave");
    game = answer(game, 2, "stay");

    expect(monster(game, 0).place).toBe("city");
    expect(monster(game, 0).vp).toBe(1);
    expect(monster(game, 1).place).toBe("outside");
    expect(monster(game, 2).place).toBe("bay");
  });

  it("stays Outside when both defenders stay", () => {
    let game = answer(attackFive(), 2, "stay");
    game = answer(game, 1, "stay");

    expect(monster(game, 0).place).toBe("outside");
    expect(monster(game, 0).vp).toBe(0);
    expect(monster(game, 1).place).toBe("city");
    expect(monster(game, 2).place).toBe("bay");
  });

  it("rejects an unknown Decision, another Seat, or an answer after the batch", () => {
    const game = attackFive();
    const first = game.decisions?.[0];
    if (first === undefined) {
      throw new Error("expected a Decision");
    }

    expect(
      step(
        game,
        { type: "answerDecision", decisionId: "nope", response: "stay" },
        pack,
        scriptedRng(),
      ),
    ).toEqual(game);
    expect(
      step(
        game,
        { type: "answerDecision", seat: 3, decisionId: first.id, response: "stay" },
        pack,
        scriptedRng(),
      ),
    ).toEqual(game);

    const resolved = answer(answer(game, 1, "stay"), 2, "stay");
    expect(
      step(
        resolved,
        { type: "answerDecision", decisionId: first.id, response: "leave" },
        pack,
        scriptedRng(),
      ),
    ).toEqual(resolved);
  });

  it("still answers the first pending Decision through the v1 prompt Command", () => {
    const game = attackFive();
    const prompt = game.prompt;
    if (prompt === null) {
      throw new Error("expected a Prompt projection");
    }

    const after = step(
      game,
      { type: "answerPrompt", seat: prompt.seat, promptId: prompt.id, choice: "leave" },
      pack,
      scriptedRng(),
    );
    expect(after.decisions?.map((decision) => decision.seat)).toEqual([2]);
    expect(after.phase).toBe("awaitingYield");
  });
});

describe("Bay closure", () => {
  it("closes when 4 Monsters remain and moves the occupant into a free City without reward", () => {
    let game = newGame(5);
    game = withMonster(game, 2, { place: "bay", vp: 4, energy: 2 });

    const next = eliminateMonster(game, 4);

    expect(next.monsters.filter((candidate) => !candidate.eliminated)).toHaveLength(4);
    expect(monster(next, 2).place).toBe("city");
    expect(monster(next, 2).vp).toBe(4);
    expect(monster(next, 2).energy).toBe(2);
    expect(next.decisions).toEqual([]);
    expect(next.prompt).toBeNull();
  });

  it("moves the occupant Outside when the City is occupied", () => {
    let game = newGame(5);
    game = withMonster(game, 1, { place: "city" });
    game = withMonster(game, 2, { place: "bay", vp: 3 });

    const next = eliminateMonster(game, 4);

    expect(monster(next, 2).place).toBe("outside");
    expect(monster(next, 2).vp).toBe(3);
    expect(next.decisions).toEqual([]);
  });

  it("stays open while 5 Monsters remain", () => {
    let game = newGame(6);
    game = withMonster(game, 2, { place: "bay" });

    const next = eliminateMonster(game, 5);

    expect(next.monsters.filter((candidate) => !candidate.eliminated)).toHaveLength(5);
    expect(monster(next, 2).place).toBe("bay");
  });

  it("closes immediately for an off-turn elimination without passing the Turn", () => {
    let game = newGame(5);
    game = withMonster(game, 2, { place: "bay" });
    const turnBefore = game.turn;

    const next = eliminateMonster(game, 4);

    expect(next.turn).toEqual(turnBefore);
    expect(monster(next, 2).place).toBe("city");
  });

  it("closes when card damage eliminates a Monster during the buy step", () => {
    const bombPack = {
      ...pack,
      cards: [
        ...pack.cards,
        {
          id: "fixture.bomb",
          cost: 0,
          kind: "discard" as const,
          effects: [{ type: "damageAllOthers" as const, amount: 5 }],
        },
      ],
    };
    let game = withMonster(newGame(5), 2, { place: "bay" });
    game = withMonster(game, 4, { life: 1 });
    game = {
      ...game,
      phase: "buying",
      dice: [],
      rollsUsed: 1,
      shop: ["fixture.bomb", null, null],
      deck: [],
    };

    game = step(game, { type: "buy", seat: 0, slot: 0 }, bombPack, scriptedRng());

    expect(monster(game, 4).eliminated).toBe(true);
    expect(monster(game, 2).place).toBe("city");
    expect(monster(game, 2).vp).toBe(0);
    expect(game.decisions).toEqual([]);
  });

  it("keeps a surviving Bay defender's Wound in the Bay until the Yield set resolves", () => {
    let game = newGame(5);
    game = withMonster(game, 1, { place: "city", life: 1 });
    game = withMonster(game, 2, { place: "bay" });
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));

    expect(monster(game, 1).eliminated).toBe(true);
    // The Bay closer wins: the Wound was taken in the Bay, so the Decision must
    // say Bay even though the Bay no longer exists once the set resolves.
    expect(monster(game, 2).place).toBe("bay");
    expect(game.decisions?.map((decision) => decision.seat)).toEqual([2]);
    expect(game.decisions?.[0]?.place).toBe("bay");
    expect(game.phase).toBe("awaitingYield");

    game = answer(game, 2, "leave");
    expect(monster(game, 0).place).toBe("city");
    expect(monster(game, 2).place).toBe("outside");
  });

  it("closes the Bay after the set and before entry when the defender stays", () => {
    let game = newGame(5);
    game = withMonster(game, 1, { place: "city", life: 1 });
    game = withMonster(game, 2, { place: "bay" });
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));

    game = answer(game, 2, "stay");

    expect(monster(game, 2).place).toBe("city");
    expect(monster(game, 0).place).toBe("outside");
    expect(game.monsters.every((candidate) => candidate.place !== "bay")).toBe(true);
  });
});

describe("Duel rewards", () => {
  it("grants 1 Energy instead of 1 Victory Point when entering the City through a Yield", () => {
    let game = withMonster(newGame(2), 1, { place: "city" });
    game = commit(roll(game, ["smash", "1", "2", "3", "heart", "heart"]));
    game = answer(game, 1, "leave");

    expect(monster(game, 0).place).toBe("city");
    expect(monster(game, 0).vp).toBe(0);
    expect(monster(game, 0).energy).toBe(1);
  });
});

function attackFive(): GameState {
  return commit(roll(fiveWithTokyo(), ["smash", "heart", "heart", "energy", "energy", "energy"]));
}

describe("Bay wounding boundaries", () => {
  it("wounds every Outside Monster when the roller is in the City", () => {
    let game = newGame(5);
    game = withMonster(game, 0, { place: "city" });
    game = withMonster(game, 1, { place: "bay" });
    game = commit(roll(game, ["smash", "smash", "heart", "heart", "heart", "heart"]));

    expect(monster(game, 1).life).toBe(10);
    for (const seat of [2, 3, 4]) {
      expect(monster(game, seat).life).toBe(8);
    }
    expect(game.prompt).toBeNull();
  });

  it("wounds every Outside Monster when the roller is in the Bay", () => {
    let game = newGame(5);
    game = withMonster(game, 0, { place: "bay" });
    game = withMonster(game, 1, { place: "city" });
    game = commit(roll(game, ["smash", "smash", "heart", "heart", "heart", "heart"]));

    expect(monster(game, 1).life).toBe(10);
    for (const seat of [2, 3, 4]) {
      expect(monster(game, seat).life).toBe(8);
    }
    expect(game.prompt).toBeNull();
  });

  it("wounds both City and Bay when the roller is Outside", () => {
    const game = attackFive();

    expect(monster(game, 1).life).toBe(9);
    expect(monster(game, 2).life).toBe(9);
    expect(monster(game, 3).life).toBe(10);
  });

  it("gives a six-player Game the same City and Bay Decisions", () => {
    let game = withMonster(newGame(6), 1, { place: "city" });
    game = withMonster(game, 2, { place: "bay" });
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));

    expect(game.decisions?.map((decision) => decision.seat)).toEqual([1, 2]);
    expect(monster(game, 1).life).toBe(9);
    expect(monster(game, 2).life).toBe(9);
  });
});

describe("Tokyo entry at 5–6 players", () => {
  it("enters the City when Tokyo is empty", () => {
    const game = commit(roll(newGame(5), ["smash", "heart", "heart", "heart", "energy", "energy"]));

    expect(monster(game, 0).place).toBe("city");
    expect(monster(game, 0).vp).toBe(1);
    expect(game.decisions).toEqual([]);
  });

  it("never enters Tokyo when City and Bay both stay", () => {
    const game = attackFive();

    expect(monster(game, 0).place).toBe("outside");
    expect(monster(game, 0).vp).toBe(0);
  });

  it("enters the Bay when the City defender stays and the Bay is empty", () => {
    let game = withMonster(newGame(5), 1, { place: "city" });
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));
    expect(game.decisions?.map((decision) => decision.seat)).toEqual([1]);

    game = answer(game, 1, "stay");

    expect(monster(game, 1).place).toBe("city");
    expect(monster(game, 0).place).toBe("bay");
    expect(monster(game, 0).vp).toBe(1);
  });

  it("enters the vacated City, not the Bay, when the City defender leaves", () => {
    let game = withMonster(newGame(5), 1, { place: "city" });
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));
    game = answer(game, 1, "leave");

    expect(monster(game, 1).place).toBe("outside");
    expect(monster(game, 0).place).toBe("city");
    expect(game.monsters.every((candidate) => candidate.place !== "bay")).toBe(true);
  });

  it("answers the Bay survivor in the Bay, then closes it when the City defender dies", () => {
    let game = withMonster(newGame(5), 1, { place: "city", life: 1 });
    game = withMonster(game, 2, { place: "bay" });
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));
    expect(monster(game, 1).eliminated).toBe(true);
    // The Wound was taken in the Bay, so the Decision keeps that Place.
    expect(monster(game, 2).place).toBe("bay");
    expect(game.decisions?.map((decision) => decision.seat)).toEqual([2]);
    expect(game.decisions?.[0]?.place).toBe("bay");

    game = answer(game, 2, "stay");

    // Closure happens after the set, before entry: the survivor moves to City.
    expect(monster(game, 2).place).toBe("city");
    expect(monster(game, 0).place).toBe("outside");
  });

  it("does not slip into a free Bay when an armored City defender stays", () => {
    const armored = {
      ...pack,
      cards: [
        ...pack.cards,
        {
          id: "fixture.armor-plating",
          cost: 1,
          kind: "keep" as const,
          effects: [{ type: "damageReduction" as const, amount: 1 }],
        },
      ],
    };
    let game = withMonster(newGame(5), 1, {
      place: "city",
      keeps: ["fixture.armor-plating"],
    });
    game = step(
      game,
      { type: "roll", seat: game.turn.seat, reroll: [] },
      armored,
      scriptedRng(...six("smash", "heart", "heart", "heart", "energy", "energy")),
    );
    game = step(game, { type: "commitRoll", seat: game.turn.seat }, armored, scriptedRng());

    expect(monster(game, 1).life).toBe(10);
    expect(game.decisions).toEqual([]);
    expect(monster(game, 0).place).toBe("outside");
  });

  it("never offers a Bay Decision in a 2–4 player Game", () => {
    let game = withMonster(newGame(4), 1, { place: "city" });
    game = commit(roll(game, ["smash", "heart", "heart", "energy", "energy", "energy"]));

    expect(game.decisions?.map((decision) => decision.seat)).toEqual([1]);
    expect(game.monsters.every((candidate) => candidate.place !== "bay")).toBe(true);

    game = answer(game, 1, "stay");
    expect(game.monsters.every((candidate) => candidate.place !== "bay")).toBe(true);
    expect(monster(game, 0).place).toBe("outside");
  });
});
