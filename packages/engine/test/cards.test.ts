import { describe, expect, it } from "vitest";
import type { CardDefinition, Command, ContentPack, Face, GameState, Rng } from "../src/index.js";
import { createGame, diceCount, step, throwsPerTurn } from "../src/index.js";
import {
  firstSeatRng,
  MONSTER_IDS,
  monster,
  pack,
  scriptedRng,
  seats,
  six,
  withMonster,
} from "./helpers.js";

const CARDS: readonly CardDefinition[] = [
  {
    id: "keep.spiked-tail",
    cost: 1,
    kind: "keep",
    effects: [{ type: "damageBonus", amount: 1 }],
  },
  {
    id: "keep.burrowing",
    cost: 1,
    kind: "keep",
    effects: [
      { type: "damageBonus", amount: 1, condition: { kind: "inTokyo" } },
      {
        type: "trigger",
        on: "yield",
        effects: [{ type: "damageAttacker", amount: 1 }],
      },
    ],
  },
  {
    id: "keep.regeneration",
    cost: 1,
    kind: "keep",
    effects: [{ type: "healBonus", amount: 1 }],
  },
  { id: "keep.jets", cost: 1, kind: "keep", effects: [{ type: "noYieldDamage" }] },
  {
    id: "keep.background-dweller",
    cost: 1,
    kind: "keep",
    effects: [{ type: "rerollFaces", faces: ["3"] }],
  },
  {
    id: "keep.battery",
    cost: 3,
    kind: "keep",
    effects: [{ type: "energyBank", perTurn: 2 }],
  },
  {
    id: "keep.armor",
    cost: 1,
    kind: "keep",
    effects: [{ type: "damageReduction", amount: 1 }],
  },
  {
    id: "keep.extra-head",
    cost: 1,
    kind: "keep",
    effects: [{ type: "diceCount", amount: 1 }],
  },
  {
    id: "card.death-from-above",
    cost: 5,
    kind: "discard",
    effects: [{ type: "gainVp", amount: 2 }, { type: "forceYield" }, { type: "takeTokyo" }],
  },
  {
    id: "card.take-tokyo",
    cost: 1,
    kind: "discard",
    effects: [{ type: "takeTokyo" }],
  },
  {
    id: "card.heal",
    cost: 1,
    kind: "discard",
    effects: [{ type: "heal", amount: 2 }],
  },
];

const content: ContentPack = { id: "cards-fixture", monsters: pack.monsters, cards: CARDS };
const rng: Rng = { nextInt: () => 0 };

function newGame(count = 3): GameState {
  return createGame(seats(...MONSTER_IDS.slice(0, count)), content, firstSeatRng);
}

/** Puts the named cards in the Shop and the acting Seat into the buying step. */
function shopping(ids: readonly string[], game: GameState = newGame(), energy = 20): GameState {
  return withMonster(
    {
      ...game,
      phase: "buying",
      dice: [],
      rollsUsed: 1,
      prompt: null,
      decisions: [],
      yieldLeaves: [],
      shop: [ids[0] ?? null, ids[1] ?? null, ids[2] ?? null],
      deck: [],
      discard: [],
    },
    0,
    { energy },
  );
}

function buy(game: GameState, slot = 0, energy?: number): GameState {
  const command: Command =
    energy === undefined ? { type: "buy", seat: 0, slot } : { type: "buy", seat: 0, slot, energy };
  return step(game, command, content, rng);
}

function roll(game: GameState, faces: readonly Face[]): GameState {
  return step(
    game,
    { type: "roll", seat: game.turn.seat, reroll: [] },
    content,
    scriptedRng(...six(...faces)),
  );
}

function reroll(game: GameState, indices: readonly number[], faces: readonly Face[]): GameState {
  return step(
    game,
    { type: "roll", seat: game.turn.seat, reroll: indices },
    content,
    scriptedRng(...faces),
  );
}

function commit(game: GameState): GameState {
  return step(game, { type: "commitRoll", seat: game.turn.seat }, content, scriptedRng());
}

function answer(game: GameState, seat: number, choice: "stay" | "leave"): GameState {
  if (game.prompt === null) {
    throw new Error("no prompt to answer");
  }
  return step(
    game,
    { type: "answerPrompt", seat, promptId: game.prompt.id, choice },
    content,
    scriptedRng(),
  );
}

/** Answers a specific v2 Decision by its Seat, not just the first Prompt. */
function decide(game: GameState, seat: number, choice: "stay" | "leave"): GameState {
  const decision = (game.decisions ?? []).find((candidate) => candidate.seat === seat);
  if (decision === undefined) {
    throw new Error(`no Decision for seat ${seat}`);
  }
  return step(
    game,
    { type: "answerDecision", seat, decisionId: decision.id, response: choice },
    content,
    scriptedRng(),
  );
}

function endTurn(game: GameState, seat = game.turn.seat): GameState {
  return step(game, { type: "endTurn", seat }, content, rng);
}

describe("damageBonus", () => {
  it("adds to the Attack size for every target and to the Yield cause", () => {
    let game = withMonster(newGame(), 0, { keeps: ["keep.spiked-tail"] });
    game = withMonster(game, 1, { place: "city" });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));

    expect(monster(game, 1).life).toBe(7);
    expect(game.prompt).toMatchObject({ seat: 1, attack: 3, wounds: 3 });
  });

  it("honours an inTokyo condition", () => {
    let outside = withMonster(newGame(), 0, { keeps: ["keep.burrowing"] });
    outside = withMonster(outside, 1, { place: "city" });
    outside = commit(roll(outside, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(outside, 1).life).toBe(9);

    let city = withMonster(newGame(), 0, { place: "city", keeps: ["keep.burrowing"] });
    city = commit(roll(city, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(city, 1).life).toBe(8);
  });

  it("does not fire without an Attack", () => {
    const game = withMonster(newGame(), 0, { keeps: ["keep.spiked-tail"] });
    const after = commit(roll(game, ["1", "2", "3", "heart", "energy", "1"]));
    expect(monster(after, 1).life).toBe(10);
    expect(after.prompt).toBeNull();
  });
});

describe("healBonus", () => {
  it("adds one Life to a heart heal", () => {
    let game = withMonster(newGame(), 0, { life: 5, keeps: ["keep.regeneration"] });
    game = commit(roll(game, ["heart", "heart", "1", "1", "1", "1"]));
    expect(monster(game, 0).life).toBe(8);
  });

  it("adds one Life to a Power-card heal", () => {
    let game = withMonster(newGame(), 0, { life: 5, keeps: ["keep.regeneration"] });
    game = buy(shopping(["card.heal"], game), 0);
    expect(monster(game, 0).life).toBe(8);
  });

  it("does not heal in Tokyo or overheal", () => {
    let tokyo = withMonster(newGame(), 0, {
      place: "city",
      life: 5,
      keeps: ["keep.regeneration"],
    });
    tokyo = commit(roll(tokyo, ["heart", "heart", "1", "1", "1", "1"]));
    expect(monster(tokyo, 0).life).toBe(5);

    let capped = withMonster(newGame(), 0, { life: 9, keeps: ["keep.regeneration"] });
    capped = commit(roll(capped, ["heart", "1", "1", "1", "1", "1"]));
    expect(monster(capped, 0).life).toBe(10);
  });
});

describe("noYieldDamage", () => {
  it("defers the Wound and waives it when the defender leaves", () => {
    let game = withMonster(newGame(), 1, { place: "city", keeps: ["keep.jets"] });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));

    expect(monster(game, 1).life).toBe(10);
    expect(game.prompt).toMatchObject({ seat: 1, attack: 2, wounds: 2 });

    game = answer(game, 1, "leave");
    expect(monster(game, 1).life).toBe(10);
    expect(monster(game, 1).place).toBe("outside");
    expect(monster(game, 0).place).toBe("city");
  });

  it("applies the Wound when the defender stays", () => {
    let game = withMonster(newGame(), 1, { place: "city", keeps: ["keep.jets"] });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));
    game = answer(game, 1, "stay");

    expect(monster(game, 1).life).toBe(8);
    expect(monster(game, 1).place).toBe("city");
    expect(monster(game, 0).place).toBe("outside");
  });

  it("lets a defender escape a lethal Attack, and still dies if it stays", () => {
    let escaped = withMonster(newGame(), 1, { place: "city", life: 2, keeps: ["keep.jets"] });
    escaped = commit(roll(escaped, ["smash", "smash", "1", "1", "1", "1"]));
    escaped = answer(escaped, 1, "leave");
    expect(monster(escaped, 1).eliminated).toBe(false);
    expect(monster(escaped, 1).life).toBe(2);

    let stayed = withMonster(newGame(), 1, { place: "city", life: 2, keeps: ["keep.jets"] });
    stayed = commit(roll(stayed, ["smash", "smash", "1", "1", "1", "1"]));
    stayed = answer(stayed, 1, "stay");
    expect(monster(stayed, 1).eliminated).toBe(true);
    expect(monster(stayed, 0).place).toBe("city");
  });

  it("does not prompt when Armor Plating reduces the Attack to zero", () => {
    let game = withMonster(newGame(), 1, {
      place: "city",
      keeps: ["keep.jets", "keep.armor"],
    });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(game.prompt).toBeNull();
    expect(monster(game, 1).life).toBe(10);
    expect(game.phase).toBe("buying");
  });

  it("resolves independently from a second defender in Bay", () => {
    let game = newGame(5);
    game = withMonster(game, 1, { place: "city", keeps: ["keep.jets"] });
    game = withMonster(game, 2, { place: "bay" });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));

    expect(monster(game, 1).life).toBe(10);
    expect(monster(game, 2).life).toBe(8);
    expect(game.phase).toBe("awaitingYield");
    expect((game.decisions ?? []).map((decision) => decision.seat)).toEqual([1, 2]);

    game = decide(game, 1, "leave");
    expect(monster(game, 1).place).toBe("city");
    expect(monster(game, 0).place).toBe("outside");
    expect(game.phase).toBe("awaitingYield");

    game = decide(game, 2, "stay");
    expect(monster(game, 1).place).toBe("outside");
    expect(monster(game, 2).place).toBe("bay");
    expect(monster(game, 2).life).toBe(8);
    expect(monster(game, 0).place).toBe("city");
    expect(game.phase).toBe("buying");
  });
});

describe("rerollFaces", () => {
  const threes: Face[] = ["3", "3", "3", "1", "1", "1"];

  it("rerolls the named face without spending a throw", () => {
    let game = withMonster(newGame(), 0, { keeps: ["keep.background-dweller"] });
    game = roll(game, threes);
    expect(game.rollsUsed).toBe(1);

    game = reroll(game, [0, 1, 2], ["2", "2", "2"]);
    expect(game.rollsUsed).toBe(1);
    expect(game.dice).toEqual(["2", "2", "2", "1", "1", "1"]);
  });

  it("keeps working after the normal throws are spent", () => {
    let game = withMonster(newGame(), 0, { keeps: ["keep.background-dweller"] });
    game = roll(game, threes);
    game = reroll(game, [3], ["2"]);
    game = reroll(game, [4], ["2"]);
    expect(game.rollsUsed).toBe(throwsPerTurn(game, 0, content));

    game = reroll(game, [0, 1], ["2", "2"]);
    expect(game.rollsUsed).toBe(throwsPerTurn(game, 0, content));
  });

  it("is a normal throw when the reroll mixes a 3 with another face", () => {
    let game = withMonster(newGame(), 0, { keeps: ["keep.background-dweller"] });
    game = roll(game, threes);
    game = reroll(game, [0, 3], ["2", "2"]);
    expect(game.rollsUsed).toBe(2);
  });

  it("does not help without the Keep", () => {
    let game = newGame();
    game = roll(game, threes);
    game = reroll(game, [3], ["2"]);
    game = reroll(game, [4], ["2"]);
    const atLimit = game;
    expect(reroll(atLimit, [0], ["2"])).toBe(atLimit);
  });
});

describe("energyBank", () => {
  function withBattery(energy: number): GameState {
    return buy(shopping(["keep.battery"], newGame(2)), 0, energy);
  }

  it("loads the reserve and matches it from the bank", () => {
    const game = withBattery(3);
    expect(monster(game, 0).energy).toBe(20 - 3 - 3);
    expect(monster(game, 0).energyBank?.energy).toBe(6);
    expect(monster(game, 0).keeps).toEqual(["keep.battery"]);
  });

  it("pays out per turn and discards the card when empty", () => {
    let game = withBattery(3);
    expect(monster(game, 0).energyBank?.energy).toBe(6);

    // Seat 1's turn, then back to Seat 0.
    game = { ...game, phase: "buying" };
    game = endTurn(game, 0);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 1);
    expect(monster(game, 0).energy).toBe(20 - 3 - 3 + 2);
    expect(monster(game, 0).energyBank?.energy).toBe(4);

    for (let turn = 0; turn < 2; turn += 1) {
      game = { ...game, phase: "buying" };
      game = endTurn(game, 0);
      game = { ...game, phase: "buying" };
      game = endTurn(game, 1);
    }
    expect(monster(game, 0).energy).toBe(20);
    expect(monster(game, 0).energyBank).toBeUndefined();
    expect(monster(game, 0).keeps).toEqual([]);
    expect(game.discard).toContain("keep.battery");
  });

  it("takes only what is left and discards a card loaded with nothing", () => {
    let game = buy(shopping(["keep.battery"], newGame(2)), 0, 1);
    expect(monster(game, 0).energyBank?.energy).toBe(2);

    game = { ...game, phase: "buying" };
    game = endTurn(game, 0);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 1);
    expect(monster(game, 0).energyBank).toBeUndefined();
    expect(monster(game, 0).keeps).toEqual([]);
  });

  it("discards a card bought with no Energy on it", () => {
    let game = buy(shopping(["keep.battery"], newGame(2)), 0);
    expect(monster(game, 0).energyBank).toEqual({
      cardId: "keep.battery",
      energy: 0,
      perTurn: 2,
    });

    game = { ...game, phase: "buying" };
    game = endTurn(game, 0);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 1);
    expect(monster(game, 0).energyBank).toBeUndefined();
    expect(monster(game, 0).keeps).toEqual([]);
    expect(game.discard).toContain("keep.battery");
  });

  it("returns the Game unchanged when the load cannot be paid", () => {
    const game = shopping(["keep.battery"], newGame(), 3);
    expect(buy(game, 0, 1)).toBe(game);
    expect(monster(buy(game, 0, 1), 0).energy).toBe(3);
  });
});

describe("takeTokyo and forceYield", () => {
  it("yields every other Tokyo occupant and enters City with its entry reward", () => {
    let game = newGame(5);
    game = withMonster(game, 1, { place: "city" });
    game = withMonster(game, 2, { place: "bay" });
    game = buy(shopping(["card.death-from-above"], game, 10), 0);

    expect(monster(game, 0).place).toBe("city");
    expect(monster(game, 0).vp).toBe(3);
    expect(monster(game, 1).place).toBe("outside");
    expect(monster(game, 2).place).toBe("outside");
    expect(game.phase).toBe("buying");
    expect(game.prompt).toBeNull();
  });

  it("does not score entry when already in Tokyo", () => {
    let game = newGame(5);
    game = withMonster(game, 0, { place: "city" });
    game = withMonster(game, 1, { place: "bay" });
    game = buy(shopping(["card.death-from-above"], game, 10), 0);

    expect(monster(game, 0).place).toBe("city");
    expect(monster(game, 0).vp).toBe(2);
    expect(monster(game, 1).place).toBe("outside");
  });

  it("grants the Duel entry reward instead of Victory Points", () => {
    let game = newGame(2);
    game = withMonster(game, 1, { place: "city" });
    game = withMonster(game, 0, { energy: 10 });
    game = buy(shopping(["card.death-from-above"], game, 10), 0);

    expect(monster(game, 0).place).toBe("city");
    expect(monster(game, 0).vp).toBe(2);
    expect(monster(game, 0).energy).toBe(6);
  });

  it("takes the Bay when City is occupied", () => {
    let game = newGame(5);
    game = withMonster(game, 1, { place: "city" });

    const after = buy(shopping(["card.take-tokyo"], game, 10), 0);

    expect(monster(after, 0).place).toBe("bay");
    expect(monster(after, 0).vp).toBe(1);
    expect(monster(after, 1).place).toBe("city");
  });

  it("scores nothing when both Tokyo places are occupied", () => {
    let game = newGame(5);
    game = withMonster(game, 1, { place: "city" });
    game = withMonster(game, 2, { place: "bay" });

    const after = buy(shopping(["card.take-tokyo"], game, 10), 0);

    expect(monster(after, 0).place).toBe("outside");
    expect(monster(after, 0).vp).toBe(0);
  });
});

describe("static dice and reroll modifiers", () => {
  it("count extra dice and throws", () => {
    const game = newGame();
    expect(diceCount(game, 0, content)).toBe(6);
    expect(throwsPerTurn(game, 0, content)).toBe(3);
    const withHead = withMonster(game, 0, { keeps: ["keep.extra-head"] });
    expect(diceCount(withHead, 0, content)).toBe(7);
  });
});
