import { describe, expect, it } from "vitest";
import type { GameState } from "../src/index.js";
import { step } from "../src/index.js";
import { monster, newGame, pack, scriptedRng, six, withMonster } from "./helpers.js";

function roll(game: GameState, faces: Parameters<typeof six>) {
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

function answer(game: GameState, seat: number, choice: "stay" | "leave") {
  if (game.prompt === null) {
    throw new Error("no prompt to answer");
  }
  return step(
    game,
    { type: "answerPrompt", seat, promptId: game.prompt.id, choice },
    pack,
    scriptedRng(),
  );
}

describe("Resolve Dice: numbered sets, Energy, Hearts", () => {
  it("scores a numbered triple at its face value", () => {
    const game = commit(roll(newGame(), ["3", "3", "3", "heart", "energy", "smash"]));
    expect(monster(game, 0).vp).toBe(3);
    expect(game.phase).toBe("buying");
  });

  it("adds one VP per die beyond a triple", () => {
    const game = commit(roll(newGame(), ["3", "3", "3", "3", "energy", "smash"]));
    expect(monster(game, 0).vp).toBe(4);
  });

  it("scores no numbered face without a triple", () => {
    const game = commit(roll(newGame(), ["1", "2", "3", "1", "2", "3"]));
    expect(monster(game, 0).vp).toBe(0);
  });

  it("scores each qualifying triple separately", () => {
    const game = commit(roll(newGame(), ["1", "1", "1", "2", "2", "2"]));
    expect(monster(game, 0).vp).toBe(3);
  });

  it("gives one Energy per energy face", () => {
    const game = commit(roll(newGame(), ["energy", "energy", "energy", "1", "1", "1"]));
    expect(monster(game, 0).energy).toBe(3);
    expect(monster(game, 0).vp).toBe(1);
  });

  it("heals Hearts outside Tokyo, capped at maxLife", () => {
    let game = withMonster(newGame(), 0, { life: 7 });
    game = commit(roll(game, ["heart", "heart", "heart", "heart", "1", "1"]));
    expect(monster(game, 0).life).toBe(10);

    let hurt = withMonster(newGame(), 0, { life: 5 });
    hurt = commit(roll(hurt, ["heart", "heart", "1", "1", "1", "1"]));
    expect(monster(hurt, 0).life).toBe(7);
  });

  it("does nothing for Hearts while in Tokyo", () => {
    let game = withMonster(newGame(), 0, { place: "city", life: 5 });
    game = commit(roll(game, ["heart", "heart", "heart", "1", "1", "1"]));
    expect(monster(game, 0).life).toBe(5);
  });

  it("does nothing for Hearts while in the Bay", () => {
    let game = withMonster(newGame(), 0, { place: "bay", life: 5 });
    game = commit(roll(game, ["heart", "heart", "heart", "1", "1", "1"]));
    expect(monster(game, 0).life).toBe(5);
  });
});

describe("Smash is one Attack", () => {
  it("applies every Smash as one batch of Wounds and issues one prompt after the Wounds", () => {
    let game = withMonster(newGame(), 1, { place: "city" });
    game = roll(game, ["smash", "smash", "smash", "1", "1", "1"]);
    expect(monster(game, 1).life).toBe(10);

    game = commit(game);
    expect(monster(game, 1).life).toBe(7);
    expect(game.phase).toBe("awaitingYield");
    expect(game.prompt).toEqual({
      id: expect.any(String),
      seat: 1,
      kind: "yield",
      attack: 3,
      wounds: 3,
    });
  });

  it("reports the Attack and the Life actually lost, after Armor Plating", () => {
    const packWithArmor = {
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
    let game = withMonster(newGame(3), 1, {
      place: "city",
      keeps: ["fixture.armor-plating"],
    });
    game = step(
      game,
      { type: "roll", seat: game.turn.seat, reroll: [] },
      packWithArmor,
      scriptedRng(...six("smash", "smash", "smash", "1", "1", "1")),
    );
    game = step(game, { type: "commitRoll", seat: game.turn.seat }, packWithArmor, scriptedRng());

    expect(monster(game, 1).life).toBe(8);
    expect(game.prompt).toMatchObject({ seat: 1, attack: 3, wounds: 2 });
  });

  it("does not prompt when the defender is eliminated", () => {
    let game = withMonster(newGame(3), 1, { place: "city", life: 1 });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).eliminated).toBe(true);
    expect(game.prompt).toBeNull();
  });

  it("does not prompt for zero Smash", () => {
    let game = withMonster(newGame(), 1, { place: "city" });
    game = commit(roll(game, ["1", "2", "3", "heart", "energy", "1"]));
    expect(game.prompt).toBeNull();
    expect(game.phase).toBe("buying");
  });

  it("wounds every Monster outside when the roller is in Tokyo", () => {
    let game = withMonster(newGame(3), 0, { place: "city" });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(game, 0).life).toBe(10);
    expect(monster(game, 1).life).toBe(8);
    expect(monster(game, 2).life).toBe(8);
    expect(game.prompt).toBeNull();
  });

  it("wounds every Monster in Tokyo when the roller is outside", () => {
    let game = withMonster(newGame(3), 1, { place: "city" });
    game = withMonster(game, 2, { place: "bay" });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).life).toBe(9);
    expect(monster(game, 2).life).toBe(9);
    expect(monster(game, 0).life).toBe(10);
  });

  it("never wounds City from Bay or Tokyo from Tokyo", () => {
    let game = withMonster(newGame(3), 0, { place: "bay" });
    game = withMonster(game, 1, { place: "city" });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(game, 1).life).toBe(10);
    expect(monster(game, 2).life).toBe(8);
  });

  it("does not target eliminated Monsters", () => {
    let game = withMonster(newGame(3), 1, {
      place: "outside",
      life: 0,
      eliminated: true,
    });
    game = withMonster(game, 0, { place: "city" });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).life).toBe(0);
    expect(monster(game, 2).life).toBe(9);
  });
});

describe("Yield", () => {
  it("stays in Tokyo on stay, with the Wound already suffered", () => {
    let game = withMonster(newGame(), 1, { place: "city" });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));
    game = answer(game, 1, "stay");
    expect(monster(game, 1).place).toBe("city");
    expect(monster(game, 1).life).toBe(8);
    expect(monster(game, 0).place).toBe("outside");
    expect(game.prompt).toBeNull();
    expect(game.phase).toBe("buying");
  });

  it("leaves Tokyo on leave and lets the attacker enter last", () => {
    let game = withMonster(newGame(), 1, { place: "city" });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));
    game = answer(game, 1, "leave");
    expect(monster(game, 1).place).toBe("outside");
    expect(monster(game, 1).life).toBe(8);
    expect(monster(game, 0).place).toBe("city");
    expect(game.prompt).toBeNull();
    expect(game.phase).toBe("buying");
  });

  it("is the only Prompt and only its Seat may answer", () => {
    let game = withMonster(newGame(3), 1, { place: "city" });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(game.prompt).not.toBeNull();
    const before = game;
    expect(answer(game, 0, "stay")).toEqual(before);
    expect(answer(game, 2, "leave")).toEqual(before);
    expect(answer(game, 1, "stay").prompt).toBeNull();
  });
});

describe("Tokyo entry", () => {
  it("enters Tokyo last when the attacker finds it empty", () => {
    const game = commit(roll(newGame(), ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 0).place).toBe("city");
    expect(game.prompt).toBeNull();
    expect(game.phase).toBe("buying");
  });

  it("does not enter Tokyo without a Smash", () => {
    const game = commit(roll(newGame(), ["1", "2", "3", "heart", "energy", "1"]));
    expect(monster(game, 0).place).toBe("outside");
  });

  it("enters Tokyo when the defender is eliminated by the Attack", () => {
    let game = withMonster(newGame(3), 1, { place: "city", life: 1 });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).eliminated).toBe(true);
    expect(monster(game, 1).place).toBe("outside");
    expect(monster(game, 0).place).toBe("city");
    expect(game.result).toBeNull();
  });

  it("does not enter when the defender stays", () => {
    let game = withMonster(newGame(), 1, { place: "city" });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    game = answer(game, 1, "stay");
    expect(monster(game, 0).place).toBe("outside");
  });

  it("applies Hearts before entry (ADR-0012: entry is last)", () => {
    let game = withMonster(newGame(3), 0, { life: 7 });
    game = withMonster(game, 1, { place: "city", life: 1 });
    game = commit(roll(game, ["smash", "heart", "heart", "1", "1", "1"]));
    expect(monster(game, 1).eliminated).toBe(true);
    expect(monster(game, 0).life).toBe(9);
    expect(monster(game, 0).place).toBe("city");
  });

  it("moves an eliminated Monster's Keep cards to the discard pile", () => {
    let game = withMonster(newGame(3), 1, {
      place: "city",
      life: 1,
      keeps: ["fixture.keep.max-life"],
    });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).keeps).toEqual([]);
    expect(game.discard).toContain("fixture.keep.max-life");
  });
});

describe("Duel rewards", () => {
  it("grants 1 Energy instead of 1 Victory Point on entering Tokyo", () => {
    const game = commit(roll(newGame(2), ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 0).vp).toBe(3);
    expect(monster(game, 0).energy).toBe(1);
    expect(monster(game, 0).place).toBe("city");
  });

  it("does not grant the Duel entry reward in a three-Monster Game", () => {
    const game = commit(roll(newGame(3), ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 0).vp).toBe(4);
    expect(monster(game, 0).energy).toBe(0);
  });
});
