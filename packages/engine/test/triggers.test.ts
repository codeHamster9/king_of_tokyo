import { describe, expect, it } from "vitest";
import type {
  CardDefinition,
  ContentPack,
  DecisionAnswer,
  DecisionResponse,
  Face,
  GameState,
  Rng,
} from "../src/index.js";
import { createGame, diceCount, step, throwsPerTurn } from "../src/index.js";
import {
  firstSeatRng,
  pack as fixture,
  MONSTER_IDS,
  monster,
  scriptedRng,
  seats,
  six,
  withMonster,
} from "./helpers.js";

/**
 * The v2.1 slice of `base-v2`, copied as engine-local data so the engine suite
 * does not depend on the content package. Ids and effects match `base-v2`.
 */
const CARDS: readonly CardDefinition[] = [
  // Keep statics and the older v2.0 cards the trigger tests lean on.
  { id: "keep.spiked-tail", cost: 1, kind: "keep", effects: [{ type: "damageBonus", amount: 1 }] },
  { id: "keep.armor", cost: 1, kind: "keep", effects: [{ type: "damageReduction", amount: 1 }] },
  { id: "keep.jets", cost: 1, kind: "keep", effects: [{ type: "noYieldDamage" }] },
  { id: "keep.extra-head", cost: 1, kind: "keep", effects: [{ type: "diceCount", amount: 1 }] },
  { id: "keep.giant-brain", cost: 1, kind: "keep", effects: [{ type: "rerolls", amount: 1 }] },
  {
    id: "keep.background-dweller",
    cost: 1,
    kind: "keep",
    effects: [{ type: "rerollFaces", faces: ["3"] }],
  },
  {
    id: "card.battery-monster",
    cost: 3,
    kind: "keep",
    effects: [{ type: "energyBank", perTurn: 2 }],
  },
  {
    id: "card.even-bigger",
    cost: 1,
    kind: "keep",
    effects: [
      { type: "maxLife", amount: 2 },
      { type: "heal", amount: 2 },
    ],
  },
  {
    id: "card.acid-attack",
    cost: 1,
    kind: "keep",
    effects: [
      { type: "trigger", on: "startOfTurn", effects: [{ type: "damageAttackable", amount: 1 }] },
    ],
  },
  {
    id: "card.alpha-monster",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "attack", effects: [{ type: "gainVp", amount: 1 }] }],
  },
  {
    id: "card.fire-breathing",
    cost: 1,
    kind: "keep",
    effects: [
      { type: "trigger", on: "attack", effects: [{ type: "damageNeighbours", amount: 1 }] },
    ],
  },
  {
    id: "card.poison-spit",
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
    id: "card.shrink-ray",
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
    id: "card.burrowing",
    cost: 1,
    kind: "keep",
    effects: [
      { type: "damageBonus", amount: 1, condition: { kind: "inTokyo" } },
      { type: "trigger", on: "yield", effects: [{ type: "damageAttacker", amount: 1 }] },
    ],
  },
  {
    id: "card.camouflage",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "damaged", effects: [{ type: "damageRollHearts" }] }],
  },
  {
    id: "card.were-only-making-it-stronger",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "damaged",
        condition: { kind: "lifeLostAtLeast", amount: 2 },
        effects: [{ type: "gainEnergy", amount: 1 }],
      },
    ],
  },
  {
    id: "card.dedicated-news-team",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "buy", effects: [{ type: "gainVp", amount: 1 }] }],
  },
  {
    id: "card.friend-of-children",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "energyGain", effects: [{ type: "gainEnergy", amount: 1 }] }],
  },
  {
    id: "card.eater-of-the-dead",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "death", effects: [{ type: "gainVp", amount: 3 }] }],
  },
  {
    id: "card.energy-hoarder",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "endOfTurn",
        effects: [{ type: "gainVpPerEnergy", amount: 1, per: 6 }],
      },
    ],
  },
  {
    id: "card.herbivore",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "endOfTurn",
        condition: { kind: "noDamageDealt" },
        effects: [{ type: "gainVp", amount: 1 }],
      },
    ],
  },
  {
    id: "card.solar-powered",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "endOfTurn",
        condition: { kind: "energyAtMost", amount: 0 },
        effects: [{ type: "gainEnergy", amount: 1 }],
      },
    ],
  },
  {
    id: "card.rooting-for-the-underdog",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "endOfTurn",
        condition: { kind: "fewestVp" },
        effects: [{ type: "gainVp", amount: 1 }],
      },
    ],
  },
  {
    id: "card.metamorph",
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
    id: "card.urbavore",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "startOfTurn",
        condition: { kind: "inTokyo" },
        effects: [{ type: "gainVp", amount: 1 }],
      },
      { type: "damageBonus", amount: 1, condition: { kind: "inTokyo" } },
    ],
  },
  {
    id: "card.gourmet",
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
    id: "card.complete-destruction",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "rollPattern",
        condition: { kind: "pattern", faces: ["1", "2", "3", "heart", "smash", "energy"] },
        effects: [{ type: "gainVp", amount: 9 }],
      },
    ],
  },
  {
    id: "card.poison-quills",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "rollPattern",
        condition: { kind: "pattern", faces: ["2", "2", "2"] },
        effects: [{ type: "damageAllOthers", amount: 2 }],
      },
    ],
  },
  {
    id: "card.omnivore",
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
    id: "card.freeze-time",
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
    id: "card.psychic-probe",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "otherRoll",
        choice: { kind: "targetDie", optional: true },
        effects: [{ type: "rerollOtherDie", discardOn: "heart" }],
      },
    ],
  },
  {
    id: "card.smoke-cloud",
    cost: 1,
    kind: "keep",
    effects: [{ type: "token", token: "smoke", amount: 3, target: "self" }],
  },
  { id: "card.mimic", cost: 1, kind: "keep", effects: [{ type: "special", special: "mimic" }] },
  {
    id: "card.it-has-a-child",
    cost: 1,
    kind: "keep",
    effects: [{ type: "special", special: "itHasAChild" }],
  },
  {
    id: "card.frenzy",
    cost: 1,
    kind: "discard",
    effects: [{ type: "special", special: "extraTurn" }],
  },
  {
    id: "card.parasitic-tentacles",
    cost: 1,
    kind: "keep",
    effects: [{ type: "special", special: "parasiticTentacles" }],
  },
  {
    id: "card.opportunist",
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
    id: "fx.opportunist-two",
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
    id: "fx.probe-two",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "otherRoll",
        choice: { kind: "targetDie", optional: true },
        effects: [{ type: "rerollOtherDie", discardOn: "heart" }],
      },
    ],
  },
  {
    id: "fx.eater-two",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "death", effects: [{ type: "gainVp", amount: 3 }] }],
  },
  {
    id: "fx.tap",
    cost: 1,
    kind: "keep",
    effects: [{ type: "trigger", on: "endOfTurn", effects: [{ type: "gainEnergy", amount: 1 }] }],
  },
  {
    id: "fx.thrifty",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "trigger",
        on: "endOfTurn",
        condition: { kind: "energyAtMost", amount: 0 },
        effects: [{ type: "gainVp", amount: 1 }],
      },
    ],
  },
  {
    id: "card.herd-culler",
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
    id: "card.stretchy",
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
    id: "card.plot-twist",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        choice: { kind: "targetDie", optional: false },
        discardWhenUsed: true,
        effects: [{ type: "changeDie", anyResult: true }],
      },
    ],
  },
  {
    id: "card.wings",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        cost: { energy: 2 },
        effects: [{ type: "preventDamage", scope: "turn" }],
      },
    ],
  },
  {
    id: "card.rapid-healing",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        cost: { energy: 2 },
        effects: [{ type: "heal", amount: 1 }],
      },
    ],
  },
  {
    id: "card.energy-drink",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        cost: { energy: 1 },
        effects: [{ type: "rerolls", amount: 1 }],
      },
    ],
  },
  {
    id: "card.made-in-a-lab",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "activated",
        timing: "buying",
        choice: { kind: "peekDeck", optional: true },
        effects: [{ type: "peekDeck", count: 1 }, { type: "buyRevealed" }],
      },
    ],
  },
  {
    id: "card.regeneration",
    cost: 1,
    kind: "keep",
    effects: [{ type: "healBonus", amount: 1 }],
  },
  {
    id: "card.healing-ray",
    cost: 1,
    kind: "keep",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        choice: { kind: "targetMonster", optional: false },
        effects: [{ type: "healOther", energyPerLife: 2 }],
      },
    ],
  },
  { id: "card.corner-store", cost: 3, kind: "discard", effects: [{ type: "gainVp", amount: 1 }] },
  { id: "card.heal", cost: 3, kind: "discard", effects: [{ type: "heal", amount: 2 }] },
  {
    id: "card.gas-refinery",
    cost: 6,
    kind: "discard",
    effects: [
      { type: "gainVp", amount: 2 },
      { type: "damageAllOthers", amount: 3 },
    ],
  },
];

const content: ContentPack = { id: "trigger-fixture", monsters: fixture.monsters, cards: CARDS };
const fixedRng: Rng = { nextInt: () => 0 };

function newGame(count = 3): GameState {
  return createGame(seats(...MONSTER_IDS.slice(0, count)), content, firstSeatRng);
}

function shopping(ids: readonly string[], game: GameState = newGame(), energy = 20): GameState {
  return withMonster(
    {
      ...game,
      phase: "buying",
      dice: [],
      rollsUsed: 1,
      prompt: null,
      decisions: [],
      pendingDecisions: [],
      resume: [],
      shop: [ids[0] ?? null, ids[1] ?? null, ids[2] ?? null],
      deck: [],
      discard: [],
    },
    0,
    { energy },
  );
}

function buy(game: GameState, slot = 0, energy?: number): GameState {
  return step(
    game,
    energy === undefined ? { type: "buy", seat: 0, slot } : { type: "buy", seat: 0, slot, energy },
    content,
    fixedRng,
  );
}

function roll(game: GameState, faces: readonly Face[], rng: Rng = scriptedRng(...six(...faces))) {
  return step(game, { type: "roll", seat: game.turn.seat, reroll: [] }, content, rng);
}

function commit(game: GameState, rng: Rng = scriptedRng()): GameState {
  return step(game, { type: "commitRoll", seat: game.turn.seat }, content, rng);
}

function endTurn(game: GameState, seat = game.turn.seat): GameState {
  return step(game, { type: "endTurn", seat }, content, fixedRng);
}

function decide(
  game: GameState,
  response: DecisionResponse = "accept",
  answer?: DecisionAnswer,
  rng: Rng = scriptedRng(),
): GameState {
  const decision = (game.pendingDecisions ?? [])[0];
  if (decision === undefined) {
    throw new Error("no pending Decision");
  }
  return step(
    game,
    {
      type: "answerDecision",
      seat: decision.seat,
      decisionId: decision.id,
      response,
      ...(answer === undefined ? {} : { answer }),
    },
    content,
    rng,
  );
}

function activate(
  game: GameState,
  cardId: string,
  extra: {
    targetSeat?: number;
    dieIndex?: number;
    face?: Face;
    amount?: number;
    keepCardId?: string;
    buy?: boolean;
  } = {},
): GameState {
  return step(
    game,
    { type: "activate", seat: game.turn.seat, cardId, ...extra },
    content,
    scriptedRng(),
  );
}

describe("attack triggers", () => {
  it("Alpha Monster gains 1 VP when the roll has a Smash", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.alpha-monster"] });
    game = withMonster(game, 1, { place: "city" });
    game = commit(roll(game, ["smash", "1", "1", "2", "heart", "energy"]));
    expect(monster(game, 0).vp).toBe(1);
    expect(monster(game, 1).life).toBe(9);
  });

  it("Fire Breathing wounds both neighbours in a five-player Game", () => {
    let game = withMonster(newGame(5), 0, { keeps: ["card.fire-breathing"] });
    game = withMonster(game, 2, { place: "city" });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 2).life).toBe(9);
    expect(monster(game, 1).life).toBe(9);
    expect(monster(game, 4).life).toBe(9);
    expect(monster(game, 3).life).toBe(10);
  });

  it("Fire Breathing does not splash when the Attack wounded nobody", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.fire-breathing"] });
    // Tokyo is empty, so the Smash earns entry and deals no damage.
    game = commit(roll(game, ["smash", "1", "1", "2", "heart", "energy"]));
    expect(monster(game, 0).place).toBe("city");
    expect(monster(game, 1).life).toBe(10);
  });

  it("Poison Spit puts Poison on damaged Monsters and ticks on their turn end", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.poison-spit"] });
    game = withMonster(game, 1, { place: "city" });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    game = step(
      game,
      {
        type: "answerDecision",
        seat: 1,
        decisionId: game.decisions?.[0]?.id ?? "",
        response: "stay",
      },
      content,
      fixedRng,
    );
    expect(monster(game, 1).tokens?.poison).toBe(1);
    expect(monster(game, 1).life).toBe(9);

    game = { ...game, phase: "buying" };
    game = endTurn(game, 0);
    game = { ...game, phase: "buying" };
    // Seat 1 takes Poison at the end of its own turn, not before.
    expect(monster(game, 1).life).toBe(9);
    game = endTurn(game, 1);
    expect(monster(game, 1).life).toBe(8);
  });

  it("Poison Spit and Shrink Ray skip a Jets defender whose Wound is deferred", () => {
    let game = withMonster(newGame(3), 0, {
      keeps: ["card.poison-spit", "card.shrink-ray"],
    });
    game = withMonster(game, 1, { place: "city", keeps: ["keep.jets"] });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));

    // No Life was lost yet, so the attack trigger must not token the defender.
    expect(monster(game, 1).life).toBe(10);
    expect(monster(game, 1).tokens?.poison ?? 0).toBe(0);
    expect(monster(game, 1).tokens?.shrink ?? 0).toBe(0);
    // It still owes the Yield Decision with the deferred Wound.
    expect(game.decisions?.map((decision) => decision.seat)).toEqual([1]);
    expect(game.decisions?.[0]?.wounds).toBe(1);

    // Staying takes the Wound; the tokens were never applied to an untouched
    // defender before the answer.
    game = step(
      game,
      {
        type: "answerDecision",
        seat: 1,
        decisionId: game.decisions?.[0]?.id ?? "",
        response: "stay",
      },
      content,
      fixedRng,
    );
    expect(monster(game, 1).life).toBe(9);
    expect(monster(game, 1).tokens?.poison ?? 0).toBe(0);
    expect(monster(game, 1).tokens?.shrink ?? 0).toBe(0);
  });

  it("Shrink Ray takes one die per counter from the target", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.shrink-ray"] });
    game = withMonster(game, 1, { place: "city" });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    game = step(
      game,
      {
        type: "answerDecision",
        seat: 1,
        decisionId: game.decisions?.[0]?.id ?? "",
        response: "stay",
      },
      content,
      fixedRng,
    );
    expect(monster(game, 1).tokens?.shrink).toBe(1);
    expect(diceCount(game, 1, content)).toBe(5);
  });
});

describe("damaged triggers", () => {
  it("Camouflage rolls one die per point and each heart prevents one", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.camouflage"] });
    game = withMonster(game, 0, { place: "city" });
    game = { ...game, turn: { seat: 1, number: 2 } };
    game = roll(game, ["smash", "smash", "1", "1", "1", "1"]);
    // Two damage points, two hearts prevent both.
    game = commit(game, scriptedRng("heart", "heart"));
    expect(monster(game, 0).life).toBe(10);
  });

  it("We're Only Making It Stronger gains 1 Energy from 2+ lost Life", () => {
    let game = withMonster(newGame(3), 0, {
      place: "city",
      keeps: ["card.were-only-making-it-stronger"],
    });
    game = { ...game, turn: { seat: 1, number: 2 } };
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(game, 0).energy).toBe(1);
  });
});

describe("buy and energy triggers", () => {
  it("Dedicated News Team gains 1 VP whenever its owner buys, including itself", () => {
    const game = buy(shopping(["card.dedicated-news-team"]));
    expect(monster(game, 0).vp).toBe(1);
  });

  it("Friend of Children gains 1 extra Energy per Energy-gain event", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.friend-of-children"] });
    game = commit(roll(game, ["energy", "energy", "1", "1", "1", "1"]));
    expect(monster(game, 0).energy).toBe(3);
  });

  it("does not re-trigger Friend of Children on its own bonus", () => {
    let game = withMonster(newGame(), 0, {
      keeps: ["card.friend-of-children", "card.friend-of-children"],
    });
    game = commit(roll(game, ["energy", "1", "1", "1", "1", "1"]));
    expect(monster(game, 0).energy).toBe(3);
  });
});

describe("death triggers", () => {
  it("fires every living Eater clockwise from the dying Seat", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.eater-of-the-dead"] });
    game = withMonster(game, 2, { keeps: ["fx.eater-two"] });
    game = withMonster(game, 1, { place: "city", life: 1 });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).eliminated).toBe(true);
    // 3 VP from the five 1s, 1 for entering Tokyo, 3 from Eater.
    expect(monster(game, 0).vp).toBe(7);
    expect(monster(game, 2).vp).toBe(3);
  });

  it("Eater of the Dead gains 3 VP when any Monster reaches 0 Life", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.eater-of-the-dead"] });
    game = withMonster(game, 1, { place: "city", life: 1 });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).eliminated).toBe(true);
    // 3 VP from the five 1s, 3 from Eater, 1 for entering the emptied City.
    expect(monster(game, 0).vp).toBe(7);
  });
});

describe("start-of-turn triggers", () => {
  it("Acid Attack damages every Monster its owner can attack", () => {
    let game = buy(shopping(["card.acid-attack"]));
    game = withMonster(game, 1, { place: "city" });
    game = endTurn(game, 0);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 1);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 2);
    expect(game.turn.seat).toBe(0);
    expect(monster(game, 1).life).toBe(9);
  });

  it("Urbavore gains 1 VP when its owner begins a turn in Tokyo", () => {
    let game = buy(shopping(["card.urbavore"]));
    game = withMonster(game, 0, { place: "city" });
    game = endTurn(game, 0);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 1);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 2);
    // +2 for starting in Tokyo, +1 from Urbavore.
    expect(game.turn.seat).toBe(0);
    expect(monster(game, 0).vp).toBe(3);
  });
});

describe("end-of-turn triggers", () => {
  it("resolves one Monster's Keeps in acquisition order", () => {
    let energyFirst = withMonster(newGame(), 0, { keeps: ["fx.tap", "fx.thrifty"], energy: 0 });
    energyFirst = { ...energyFirst, phase: "buying" };
    energyFirst = endTurn(energyFirst, 0);
    // Tap gains Energy first, so Thrifty's energyAtMost condition is false.
    expect(monster(energyFirst, 0).energy).toBe(1);
    expect(monster(energyFirst, 0).vp).toBe(0);

    let vpFirst = withMonster(newGame(), 0, { keeps: ["fx.thrifty", "fx.tap"], energy: 0 });
    vpFirst = { ...vpFirst, phase: "buying" };
    vpFirst = endTurn(vpFirst, 0);
    // Thrifty sees zero Energy first, then Tap gains it.
    expect(monster(vpFirst, 0).energy).toBe(1);
    expect(monster(vpFirst, 0).vp).toBe(1);
  });

  it("Energy Hoarder scores 1 VP per 6 Energy", () => {
    let game = shopping(["card.energy-hoarder"], newGame(), 13);
    game = buy(game);
    expect(monster(game, 0).energy).toBe(12);
    game = endTurn(game, 0);
    expect(monster(game, 0).vp).toBe(2);
  });

  it("Herbivore scores only when its owner damaged nobody", () => {
    let game = buy(shopping(["card.herbivore"]));
    game = endTurn(game, 0);
    expect(monster(game, 0).vp).toBe(1);
  });

  it("Solar Powered gains 1 Energy only at zero Energy", () => {
    let game = shopping(["card.solar-powered"], newGame(), 1);
    game = buy(game);
    expect(monster(game, 0).energy).toBe(0);
    game = endTurn(game, 0);
    expect(monster(game, 0).energy).toBe(1);
  });

  it("Rooting for the Underdog gives every tied Monster 1 VP", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.rooting-for-the-underdog"] });
    game = withMonster(game, 2, { vp: 5 });
    game = { ...game, phase: "buying" };
    game = endTurn(game, 0);
    expect(monster(game, 0).vp).toBe(1);
  });

  it("Metamorph asks, then refunds the printed cost of discarded Keeps", () => {
    let game = shopping(["card.metamorph"], newGame(), 10);
    game = buy(game);
    game = withMonster(game, 0, { keeps: ["card.metamorph", "card.even-bigger"] });
    game = endTurn(game, 0);
    expect(game.pendingDecisions?.[0]?.kind).toBe("choice");
    game = decide(game, "accept", { cardIds: ["card.even-bigger"] });
    expect(monster(game, 0).energy).toBe(9 + 1);
    expect(game.discard).toContain("card.even-bigger");
    expect(game.turn.seat).toBe(1);
    expect(game.phase).toBe("awaitingRoll");
  });
});

describe("roll-pattern triggers", () => {
  it("Gourmet adds 2 VP to a 1-1-1 score", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.gourmet"] });
    game = commit(roll(game, ["1", "1", "1", "heart", "energy", "smash"]));
    // 1 for the triple, 2 from Gourmet, 1 for the entry the Smash earns.
    expect(monster(game, 0).vp).toBe(4);
  });

  it("Complete Destruction adds 9 VP for all six faces", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.complete-destruction"] });
    game = commit(roll(game, ["1", "2", "3", "heart", "energy", "smash"]));
    // 9 from Complete Destruction, 1 for entering Tokyo.
    expect(monster(game, 0).vp).toBe(10);
  });

  it("Poison Quills deals 2 damage to every other Monster on 2-2-2", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.poison-quills"] });
    game = commit(roll(game, ["2", "2", "2", "1", "1", "1"]));
    expect(monster(game, 1).life).toBe(8);
    expect(monster(game, 2).life).toBe(8);
  });

  it("Omnivore asks before scoring 1-2-3 and passes by default", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.omnivore"] });
    game = commit(roll(game, ["1", "2", "3", "heart", "energy", "smash"]));
    expect(game.pendingDecisions?.[0]?.kind).toBe("choice");
    expect(game.phase).toBe("awaitingYield");
    const passed = decide(game, "pass");
    // Only the 1 VP for entering Tokyo.
    expect(monster(passed, 0).vp).toBe(1);
    expect(passed.phase).toBe("buying");

    const accepted = decide(
      commit(
        roll(withMonster(newGame(), 0, { keeps: ["card.omnivore"] }), [
          "1",
          "2",
          "3",
          "heart",
          "energy",
          "smash",
        ]),
      ),
      "accept",
    );
    expect(monster(accepted, 0).vp).toBe(3);
  });
});

describe("other-roll reactions", () => {
  it("offers the pause only to other Monsters, clockwise from the roller", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.psychic-probe"] });
    game = withMonster(game, 1, { keeps: ["fx.probe-two"] });
    game = withMonster(game, 2, { keeps: ["fx.probe-two"] });
    game = { ...game, turn: { seat: 2, number: 1 }, phase: "awaitingRoll", dice: [] };
    game = roll(game, ["smash", "1", "1", "1", "1", "1"]);
    game = step(game, { type: "commitRoll", seat: 2 }, content, scriptedRng());
    expect(game.pendingDecisions?.map((decision) => decision.seat)).toEqual([0, 1]);
    expect(game.pendingDecisions?.every((decision) => decision.kind === "choice")).toBe(true);
  });

  it("gives the reaction and the resumed roll-pattern pause distinct ids", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.psychic-probe"] });
    game = withMonster(game, 2, { keeps: ["card.omnivore"] });
    game = { ...game, turn: { seat: 2, number: 1 }, phase: "awaitingRoll", dice: [] };
    game = roll(game, ["1", "2", "3", "heart", "energy", "smash"]);
    game = step(game, { type: "commitRoll", seat: 2 }, content, scriptedRng());

    const reaction = game.pendingDecisions?.[0];
    expect(reaction).toMatchObject({ seat: 0, kind: "choice" });
    game = decide(game, "pass");
    // The resumed resolve must not reuse the reaction's id (ADR-0023).
    expect(game.pendingDecisions?.[0]?.seat).toBe(2);
    expect(game.pendingDecisions?.[0]?.id).not.toBe(reaction?.id);
    game = decide(game, "pass");
    expect(game.pendingDecisions).toEqual([]);
    expect(game.phase).toBe("buying");
  });

  it("Psychic Probe pauses the roll, rerolls one die, then resolves", () => {
    let game = withMonster(newGame(), 1, { keeps: ["card.psychic-probe"] });
    game = { ...game, phase: "awaitingRoll", dice: [] };
    game = roll(game, ["smash", "1", "1", "1", "1", "1"]);
    game = step(game, { type: "commitRoll", seat: game.turn.seat }, content, scriptedRng());
    expect(game.phase).toBe("awaitingYield");
    expect(game.pendingDecisions?.[0]?.kind).toBe("choice");
    expect(game.pendingDecisions?.[0]?.seat).toBe(1);

    game = decide(game, "accept", { dieIndex: 0 }, scriptedRng("1"));
    expect(game.dice[0]).toBe("1");
    expect(game.phase).toBe("buying");
    expect(monster(game, 1).keeps).toEqual(["card.psychic-probe"]);
    // Five 1s score 3, then the empty City entry adds 1.
    expect(monster(game, 0).vp).toBe(4);
  });

  it("discards Psychic Probe when its reroll lands on a Heart", () => {
    let game = withMonster(newGame(), 1, { keeps: ["card.psychic-probe"] });
    game = { ...game, phase: "awaitingRoll", dice: [] };
    game = roll(game, ["smash", "1", "1", "1", "1", "1"]);
    game = step(game, { type: "commitRoll", seat: game.turn.seat }, content, scriptedRng());
    game = decide(game, "accept", { dieIndex: 2 }, scriptedRng("heart"));
    expect(game.dice[2]).toBe("heart");
    expect(monster(game, 1).keeps).toEqual([]);
    expect(game.discard).toContain("card.psychic-probe");
  });

  it("rejects an illegal target without consuming the pause", () => {
    let game = withMonster(newGame(), 1, { keeps: ["card.psychic-probe"] });
    game = { ...game, phase: "awaitingRoll", dice: [] };
    game = roll(game, ["smash", "1", "1", "1", "1", "1"]);
    game = step(game, { type: "commitRoll", seat: game.turn.seat }, content, scriptedRng());
    const paused = game;
    const decision = game.pendingDecisions?.[0];
    if (decision === undefined) {
      throw new Error("expected a reaction");
    }
    const illegal = step(
      game,
      {
        type: "answerDecision",
        seat: decision.seat,
        decisionId: decision.id,
        response: "accept",
        answer: { dieIndex: 99 },
      },
      content,
      scriptedRng(),
    );
    expect(illegal).toBe(paused);
    expect(illegal.pendingDecisions).toHaveLength(1);
  });

  it("defaults to pass and never deadlocks the Game", () => {
    let game = withMonster(newGame(), 1, { keeps: ["card.psychic-probe"] });
    game = { ...game, phase: "awaitingRoll", dice: [] };
    game = roll(game, ["smash", "1", "1", "1", "1", "1"]);
    game = step(game, { type: "commitRoll", seat: game.turn.seat }, content, scriptedRng());
    game = decide(game, "pass");
    expect(game.phase).toBe("buying");
    expect(monster(game, 1).life).toBe(10);
  });
});

describe("reveal listeners", () => {
  it("fires every living Opportunist clockwise from the buyer, wrapping Seats", () => {
    let game = withMonster(newGame(3), 0, { keeps: ["card.opportunist"] });
    game = withMonster(game, 2, { keeps: ["fx.opportunist-two"] });
    game = {
      ...game,
      turn: { seat: 1, number: 1 },
      phase: "buying",
      shop: ["card.corner-store", null, null],
      deck: ["card.even-bigger"],
      discard: [],
      pendingDecisions: [],
      prompt: null,
      resume: [],
      monsters: game.monsters.map((monster) =>
        monster.seat === 1 ? { ...monster, energy: 20 } : monster,
      ),
    };
    game = step(game, { type: "buy", seat: 1, slot: 0 }, content, fixedRng);
    // Clockwise from Seat 1: Seat 1 (no Opportunist), Seat 2, then Seat 0.
    expect(game.pendingDecisions?.map((decision) => decision.seat)).toEqual([2, 0]);
    expect(game.pendingDecisions?.every((decision) => decision.kind === "choice")).toBe(true);
  });
});

describe("yield triggers", () => {
  it("Burrowing deals 1 damage to the Monster that wounded it", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.burrowing"] });
    game = withMonster(game, 0, { place: "city" });
    game = { ...game, turn: { seat: 1, number: 2 } };
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    const decision = game.decisions?.[0];
    if (decision === undefined) {
      throw new Error("expected a Yield");
    }
    game = step(
      game,
      { type: "answerDecision", seat: 0, decisionId: decision.id, response: "leave" },
      content,
      fixedRng,
    );
    expect(monster(game, 1).life).toBe(9);
  });
});

describe("tokens", () => {
  it("Smoke Cloud buys rerolls past the limit and discards itself when empty", () => {
    let game = buy(shopping(["card.smoke-cloud"]));
    game = { ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0 };
    game = roll(game, ["1", "1", "1", "1", "1", "1"]);
    game = { ...game, rollsUsed: 3 };
    expect(monster(game, 0).tokens?.smoke).toBe(3);
    expect(throwsPerTurn(game, 0, content)).toBe(3);

    for (let index = 0; index < 3; index += 1) {
      game = step(game, { type: "roll", seat: 0, reroll: [0] }, content, scriptedRng("heart"));
    }
    expect(monster(game, 0).tokens?.smoke).toBe(0);
    expect(monster(game, 0).keeps).toEqual([]);
    expect(game.discard).toContain("card.smoke-cloud");
    expect(game.rollsUsed).toBe(3);
  });

  it("a heart removes a Poison counter instead of healing in Tokyo", () => {
    let game = withMonster(newGame(), 0, {
      place: "city",
      life: 5,
      tokens: { poison: 1, shrink: 0, smoke: 0 },
    });
    game = commit(roll(game, ["heart", "1", "1", "1", "1", "1"]));
    expect(monster(game, 0).tokens?.poison).toBe(0);
  });
});

describe("special primitives", () => {
  it("Mimic copies another Monster's Keep and gains its passive effect", () => {
    let game = withMonster(newGame(3), 1, { keeps: ["keep.spiked-tail"] });
    game = shopping(["card.mimic"], game, 20);
    game = buy(game);
    expect(game.pendingDecisions?.[0]?.kind).toBe("mimic");
    game = decide(game, "accept", { cardId: "keep.spiked-tail" });
    expect(monster(game, 0).mimic).toEqual({ cardId: "keep.spiked-tail", seat: 1 });
    game = withMonster(game, 2, { place: "city" });
    game = { ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0, shop: [null, null, null] };
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 2).life).toBe(8);
  });

  it("It Has a Child revives with 10 Life, no VP, and no Keeps", () => {
    let game = withMonster(newGame(3), 0, {
      life: 1,
      vp: 7,
      energy: 4,
      place: "city",
      keeps: ["card.it-has-a-child"],
    });
    game = withMonster(game, 1, { place: "outside" });
    game = { ...game, turn: { seat: 1, number: 2 }, phase: "awaitingRoll", dice: [] };
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(game, 0).eliminated).toBe(false);
    expect(monster(game, 0).life).toBe(10);
    expect(monster(game, 0).vp).toBe(0);
    expect(monster(game, 0).energy).toBe(4);
    expect(monster(game, 0).keeps).toEqual([]);
    expect(game.discard).toContain("card.it-has-a-child");
  });

  it("Frenzy grants the buyer an immediate extra turn", () => {
    let game = shopping(["card.frenzy"], newGame(3), 20);
    game = buy(game);
    expect(game.extraTurns).toEqual([{ seat: 0, dicePenalty: 0 }]);
    game = endTurn(game, 0);
    expect(game.turn.seat).toBe(0);
    expect(game.turn.number).toBe(2);
    expect(game.phase).toBe("awaitingRoll");
  });

  it("Freeze Time asks, then chains extra turns with one fewer die each", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.freeze-time"] });
    game = commit(roll(game, ["1", "1", "1", "1", "1", "1"]));
    expect(game.pendingDecisions?.[0]?.kind).toBe("extraTurn");
    game = decide(game, "accept");
    expect(game.extraTurns).toEqual([{ seat: 0, dicePenalty: 1 }]);

    // The roll resolves first; finish the turn to start the extra turn.
    game = { ...game, phase: "buying" };
    game = endTurn(game, 0);
    expect(game.turn.seat).toBe(0);
    expect(game.turn.dicePenalty).toBe(1);
    expect(diceCount(game, 0, content)).toBe(5);
  });

  it("Mimic can activate a copied activated Keep", () => {
    let game = withMonster(newGame(3), 1, { keeps: ["card.herd-culler"] });
    game = withMonster(game, 0, { keeps: ["card.mimic"], energy: 10 });
    game = {
      ...game,
      phase: "awaitingRoll",
      dice: ["heart", "1", "1", "1", "1", "1"],
      rollsUsed: 1,
    };
    game = withMonster(game, 0, { mimic: { cardId: "card.herd-culler", seat: 1 } });
    game = activate(game, "card.herd-culler", { dieIndex: 0 });
    expect(game.dice[0]).toBe("1");
  });

  it("Mimic can use a copied discard-on-use Keep and discards itself", () => {
    let game = withMonster(newGame(3), 1, { keeps: ["card.plot-twist"] });
    game = withMonster(game, 0, { keeps: ["card.mimic"], energy: 10 });
    game = {
      ...game,
      phase: "awaitingRoll",
      dice: ["heart", "1", "1", "1", "1", "1"],
      rollsUsed: 1,
    };
    game = withMonster(game, 0, { mimic: { cardId: "card.plot-twist", seat: 1 } });
    game = activate(game, "card.plot-twist", { dieIndex: 0, face: "energy" });
    expect(game.dice[0]).toBe("energy");
    expect(monster(game, 0).keeps).toEqual([]);
    expect(monster(game, 0).mimic).toBeUndefined();
    expect(game.discard).toContain("card.mimic");
    expect(monster(game, 1).keeps).toEqual(["card.plot-twist"]);
  });

  it("Mimic may spend 1 Energy at the start of a turn to move its token", () => {
    let game = withMonster(newGame(3), 1, { keeps: ["keep.spiked-tail"] });
    game = withMonster(game, 2, { keeps: ["keep.armor"] });
    game = shopping(["card.mimic"], game, 20);
    game = buy(game);
    game = decide(game, "accept", { cardId: "keep.spiked-tail" });
    expect(monster(game, 0).mimic).toEqual({ cardId: "keep.spiked-tail", seat: 1 });

    game = endTurn(game, 0);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 1);
    game = { ...game, phase: "buying" };
    game = endTurn(game, 2);
    expect(game.turn.seat).toBe(0);
    expect(game.pendingDecisions?.[0]?.kind).toBe("mimic");
    const energyBefore = monster(game, 0).energy;
    game = decide(game, "accept", { cardId: "keep.armor" });
    expect(monster(game, 0).mimic).toEqual({ cardId: "keep.armor", seat: 2 });
    expect(monster(game, 0).energy).toBe(energyBefore - 1);
    expect(game.phase).toBe("awaitingRoll");
  });

  it("Parasitic Tentacles buys another Monster's Keep and pays the owner", () => {
    let game = withMonster(newGame(3), 1, { keeps: ["card.even-bigger"] });
    game = withMonster(game, 0, { keeps: ["card.parasitic-tentacles"], energy: 10 });
    game = { ...game, phase: "buying" };
    game = activate(game, "card.parasitic-tentacles", {
      targetSeat: 1,
      keepCardId: "card.even-bigger",
    });
    expect(monster(game, 0).energy).toBe(9);
    expect(monster(game, 1).energy).toBe(1);
    expect(monster(game, 0).keeps).toContain("card.even-bigger");
    expect(monster(game, 1).keeps).toEqual([]);
    expect(monster(game, 0).maxLife).toBe(12);
  });

  it("Opportunist asks when a card is revealed and may buy it", () => {
    let game = withMonster(newGame(3), 1, { keeps: ["card.opportunist"], energy: 5 });
    game = shopping(["card.corner-store", "card.heal", "card.gas-refinery"], game, 20);
    // Buying slot 0 reveals its replacement from the deck.
    game = { ...game, deck: ["card.even-bigger"] };
    game = buy(game);
    expect(game.pendingDecisions?.[0]?.kind).toBe("choice");
    expect(game.pendingDecisions?.[0]?.seat).toBe(1);
    game = decide(game, "accept", { cardId: "card.even-bigger" });
    expect(monster(game, 1).keeps).toContain("card.even-bigger");
    expect(monster(game, 1).energy).toBe(4);
  });
});

describe("activated cards", () => {
  it("Herd Culler changes one die to a 1 and is once per turn", () => {
    let game = shopping(["card.herd-culler"], newGame(), 10);
    game = buy(game);
    game = { ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0, shop: [null, null, null] };
    game = roll(game, ["heart", "1", "1", "1", "1", "1"]);
    game = activate(game, "card.herd-culler", { dieIndex: 0 });
    expect(game.dice[0]).toBe("1");

    game = { ...game, phase: "awaitingRoll" };
    expect(activate(game, "card.herd-culler", { dieIndex: 0 })).toBe(game);
  });

  it("Stretchy pays 2 Energy to set any face", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.stretchy"], energy: 5 });
    game = {
      ...game,
      phase: "awaitingRoll",
      dice: ["heart", "1", "1", "1", "1", "1"],
      rollsUsed: 1,
    };
    game = activate(game, "card.stretchy", { dieIndex: 0, face: "smash" });
    expect(game.dice[0]).toBe("smash");
    expect(monster(game, 0).energy).toBe(3);
  });

  it("Plot Twist changes a die and discards itself", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.plot-twist"], energy: 0 });
    game = {
      ...game,
      phase: "awaitingRoll",
      dice: ["heart", "1", "1", "1", "1", "1"],
      rollsUsed: 1,
    };
    game = activate(game, "card.plot-twist", { dieIndex: 0, face: "energy" });
    expect(game.dice[0]).toBe("energy");
    expect(monster(game, 0).keeps).toEqual([]);
    expect(game.discard).toContain("card.plot-twist");
  });

  it("Wings pays 2 Energy to take no damage for the rest of the turn", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.wings"], energy: 5 });
    game = { ...game, phase: "buying" };
    game = activate(game, "card.wings");
    expect(game.shields).toContain(0);
    game = { ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0 };
    game = withMonster(game, 1, { place: "outside" });
    game = withMonster(game, 0, { place: "city" });
    game = { ...game, turn: { seat: 1, number: 2 } };
    // Seat 1 attacks the City occupant; Seat 0 is shielded for the turn.
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 0).life).toBe(10);
  });

  it("Healing Ray heals a chosen Monster and it pays 2 Energy per Life", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.healing-ray"] });
    game = withMonster(game, 1, { life: 5, energy: 10 });
    game = { ...game, phase: "buying" };
    game = activate(game, "card.healing-ray", { targetSeat: 1, amount: 3 });
    expect(monster(game, 1).life).toBe(8);
    expect(monster(game, 1).energy).toBe(4);
    expect(monster(game, 0).energy).toBe(6);
  });

  it("Healing Ray needs the amount too, cannot overheal, and charges the target", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.healing-ray"], energy: 0 });
    game = withMonster(game, 1, { life: 8, maxLife: 10, energy: 3 });
    game = { ...game, phase: "buying" };

    // A target with no amount is illegal rather than a silent no-op.
    expect(activate(game, "card.healing-ray", { targetSeat: 1 })).toBe(game);

    // Asking for 5 caps at the 2 missing Life, so no over-heal.
    game = activate(game, "card.healing-ray", { targetSeat: 1, amount: 5 });
    expect(monster(game, 1).life).toBe(10);
    // Target pays only what it has: 3 Energy, not 4.
    expect(monster(game, 1).energy).toBe(0);
    expect(monster(game, 0).energy).toBe(3);
  });

  it("Rapid Healing pays 2 Energy to heal 1", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.rapid-healing"], energy: 5, life: 5 });
    game = { ...game, phase: "buying" };
    game = activate(game, "card.rapid-healing");
    expect(monster(game, 0).life).toBe(6);
    expect(monster(game, 0).energy).toBe(3);
  });

  it("Energy Drink pays 1 Energy for one extra reroll this turn", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.energy-drink"], energy: 5 });
    game = { ...game, phase: "buying" };
    game = activate(game, "card.energy-drink");
    expect(throwsPerTurn(game, 0, content)).toBe(4);
    expect(monster(game, 0).energy).toBe(4);
  });

  it("Made in a Lab peeks at the top card and may buy it", () => {
    let game = withMonster(newGame(), 0, { keeps: ["card.made-in-a-lab"], energy: 10 });
    game = { ...game, phase: "buying", shop: [null, null, null], deck: ["card.even-bigger"] };
    game = activate(game, "card.made-in-a-lab");
    expect(game.peeked?.cardId).toBe("card.even-bigger");
    // Peeking alone leaves the card on the deck.
    expect(game.deck).toEqual(["card.even-bigger"]);

    game = { ...game, phase: "buying", peeked: null };
    game = activate(game, "card.made-in-a-lab", { buy: true });
    expect(monster(game, 0).keeps).toContain("card.even-bigger");
    expect(monster(game, 0).energy).toBe(9);
    expect(game.deck).toEqual([]);
  });
});

describe("purity of trigger resolution", () => {
  it("is deterministic for the same Commands and seed", () => {
    const run = (): GameState => {
      let game = withMonster(newGame(), 0, { keeps: ["card.alpha-monster"] });
      game = withMonster(game, 1, { place: "city" });
      game = commit(roll(game, ["smash", "1", "1", "1", "heart", "energy"]));
      game = { ...game, phase: "buying" };
      game = endTurn(game, 0);
      return game;
    };
    expect(run()).toEqual(run());
  });

  it("does not resolve without a Command", () => {
    const game = withMonster(newGame(), 0, { keeps: ["card.alpha-monster"] });
    expect(step(game, { type: "commitRoll", seat: 0 }, content, fixedRng)).toBe(game);
  });
});
