import type { ContentPack, Face, GameSeat, GameState, MonsterState, Rng } from "@kot/engine";
import { createGame, effectiveCardCost, step } from "@kot/engine";
import { describe, expect, it } from "vitest";
import { BASE_V1 } from "../src/index.js";

const PACK: ContentPack = BASE_V1;
const PACED_FACES: readonly Face[] = ["1", "2", "3", "heart", "energy", "smash"];

const fixedRng: Rng = { nextInt: () => 0 };

function seats(count: number): GameSeat[] {
  return PACK.monsters.slice(0, count).map((monster, seat) => ({ seat, monsterId: monster.id }));
}

/** A scripted RNG: one face per call, in order. */
function facesRng(...faces: Face[]): Rng {
  let index = 0;
  return {
    nextInt(maxExclusive) {
      const face = faces[index];
      index += 1;
      if (face === undefined) {
        throw new Error(`scripted RNG exhausted after ${faces.length} faces`);
      }
      const value = PACED_FACES.indexOf(face);
      if (value < 0 || value >= maxExclusive) {
        throw new Error(`face ${face} is outside 0..${maxExclusive}`);
      }
      return value;
    },
  };
}

function withMonster(game: GameState, seat: number, patch: Partial<MonsterState>): GameState {
  return {
    ...game,
    monsters: game.monsters.map((monster) =>
      monster.seat === seat ? { ...monster, ...patch } : monster,
    ),
  };
}

function monster(game: GameState, seat: number): MonsterState {
  const found = game.monsters.find((candidate) => candidate.seat === seat);
  if (found === undefined) {
    throw new Error(`no Monster at seat ${seat}`);
  }
  return found;
}

function conserved(game: GameState): void {
  const shop = game.shop.filter((id) => id !== null).length;
  const keeps = game.monsters.reduce((count, current) => count + current.keeps.length, 0);
  expect(game.deck.length + shop + game.discard.length + keeps).toBe(PACK.cards.length);
}

/**
 * A Game already in the buying step with the named cards in the Shop slots, in
 * order, and every other card still in the deck. Conservation holds from here.
 */
function shopping(cardIds: readonly string[], count = 3, energy = 30): GameState {
  const ordered = [
    ...cardIds,
    ...PACK.cards.map((definition) => definition.id).filter((id) => !cardIds.includes(id)),
  ];
  const game = createGame(seats(count), PACK, fixedRng);
  return {
    ...game,
    phase: "buying",
    dice: [],
    rollsUsed: 1,
    prompt: null,
    turn: { seat: 0, number: 1 },
    shop: [ordered[0] ?? null, ordered[1] ?? null, ordered[2] ?? null],
    deck: ordered.slice(3),
    discard: [],
    monsters: game.monsters.map((current) =>
      current.seat === 0 ? { ...current, energy } : current,
    ),
  };
}

function buy(game: GameState, slot = 0, seat = 0): GameState {
  return step(game, { type: "buy", seat, slot }, PACK, fixedRng);
}

function roll(game: GameState, faces: readonly Face[]): GameState {
  return step(game, { type: "roll", seat: game.turn.seat, reroll: [] }, PACK, facesRng(...faces));
}

function commit(game: GameState): GameState {
  return step(game, { type: "commitRoll", seat: game.turn.seat }, PACK, fixedRng);
}

describe("Keep cards from docs/v1-cards.md", () => {
  it("Alien Metabolism is a Keep and reduces later purchases", () => {
    const after = buy(shopping(["card.alien-metabolism"]));
    expect(monster(after, 0).keeps).toEqual(["card.alien-metabolism"]);
    expect(monster(after, 0).energy).toBe(27);
    expect(effectiveCardCost(after, 0, "card.corner-store", PACK)).toBe(2);
    expect(effectiveCardCost(after, 0, "card.energize", PACK)).toBe(7);
    conserved(after);
  });

  it("Armor Plating reduces damage from an Attack by 1", () => {
    let game = shopping(["card.armor-plating"]);
    game = { ...game, turn: { seat: 1, number: 1 } };
    game = withMonster(game, 1, { energy: 30 });
    game = buy(game, 0, 1);
    expect(monster(game, 1).keeps).toEqual(["card.armor-plating"]);

    game = withMonster(
      { ...game, phase: "awaitingRoll", turn: { seat: 0, number: 1 }, dice: [], rollsUsed: 0 },
      1,
      { place: "city" },
    );
    game = commit(roll(game, ["smash", "smash", "smash", "1", "1", "1"]));
    expect(monster(game, 1).life).toBe(8);
    conserved(game);
  });

  it("Even Bigger raises maximum Life by 2 and heals 2 when bought", () => {
    let game = shopping(["card.even-bigger"]);
    game = withMonster(game, 0, { life: 8 });
    const after = buy(game);
    expect(monster(after, 0).maxLife).toBe(12);
    expect(monster(after, 0).life).toBe(10);
    expect(monster(after, 0).keeps).toEqual(["card.even-bigger"]);
    conserved(after);
  });

  it("Extra Head gives a seventh die", () => {
    let game = buy(shopping(["card.extra-head-1"]));
    expect(monster(game, 0).keeps).toEqual(["card.extra-head-1"]);
    game = { ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0 };
    game = roll(game, ["1", "2", "3", "heart", "energy", "smash", "1"]);
    expect(game.dice).toHaveLength(7);
    conserved(game);
  });

  it("Extra Head stacks with its second copy but never past eight dice", () => {
    let game = shopping(["card.extra-head-1", "card.extra-head-2"]);
    game = buy(game, 0);
    game = buy(game, 1);
    expect(monster(game, 0).keeps).toEqual(["card.extra-head-1", "card.extra-head-2"]);
    game = { ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0 };
    game = roll(game, ["1", "1", "1", "1", "1", "1", "1", "1"]);
    expect(game.dice).toHaveLength(8);
    conserved(game);
  });

  it("Giant Brain adds a fourth throw", () => {
    let game = buy(shopping(["card.giant-brain"]));
    expect(monster(game, 0).keeps).toEqual(["card.giant-brain"]);
    game = { ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0 };
    game = roll(game, ["1", "1", "1", "1", "1", "1"]);
    game = step(game, { type: "roll", seat: 0, reroll: [0] }, PACK, facesRng("2"));
    game = step(game, { type: "roll", seat: 0, reroll: [0] }, PACK, facesRng("3"));
    game = step(game, { type: "roll", seat: 0, reroll: [0] }, PACK, facesRng("smash"));
    expect(game.rollsUsed).toBe(4);
    expect(step(game, { type: "roll", seat: 0, reroll: [0] }, PACK, facesRng("1"))).toBe(game);
    conserved(game);
  });

  it("Nova Breath makes an Attack hit outside Monsters as well as Tokyo", () => {
    let game = buy(shopping(["card.nova-breath"], 3));
    expect(monster(game, 0).keeps).toEqual(["card.nova-breath"]);
    game = withMonster({ ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0 }, 1, {
      place: "city",
    });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).life).toBe(9);
    expect(monster(game, 2).life).toBe(9);
    expect(monster(game, 0).place).toBe("outside");
    conserved(game);
  });

  it("Nova Breath still enters instead of damaging when Tokyo is empty", () => {
    let game = buy(shopping(["card.nova-breath"], 3));
    game = { ...game, phase: "awaitingRoll", dice: [], rollsUsed: 0 };
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).life).toBe(10);
    expect(monster(game, 2).life).toBe(10);
    expect(monster(game, 0).place).toBe("city");
    conserved(game);
  });
});

describe("Discard cards from docs/v1-cards.md", () => {
  it("Apartment Building gives +3 Victory Points and goes to the discard pile", () => {
    const after = buy(shopping(["card.apartment-building"]));
    expect(monster(after, 0).vp).toBe(3);
    expect(monster(after, 0).energy).toBe(25);
    expect(after.discard).toContain("card.apartment-building");
    expect(monster(after, 0).keeps).toEqual([]);
    conserved(after);
  });

  it("Commuter Train gives +2 Victory Points", () => {
    const after = buy(shopping(["card.commuter-train"]));
    expect(monster(after, 0).vp).toBe(2);
    conserved(after);
  });

  it("Corner Store gives +1 Victory Point", () => {
    const after = buy(shopping(["card.corner-store"]));
    expect(monster(after, 0).vp).toBe(1);
    conserved(after);
  });

  it("Energize gives +9 Energy", () => {
    const after = buy(shopping(["card.energize"]));
    expect(monster(after, 0).energy).toBe(31);
    conserved(after);
  });

  it("Evacuation Orders (first copy) makes every other Monster lose 5 Victory Points", () => {
    let game = withMonster(shopping(["card.evacuation-orders-1"], 3), 1, { vp: 7 });
    game = withMonster(game, 2, { vp: 3 });
    const after = buy(game);
    expect(monster(after, 0).vp).toBe(0);
    expect(monster(after, 1).vp).toBe(2);
    expect(monster(after, 2).vp).toBe(0);
    conserved(after);
  });

  it("Evacuation Orders (second copy) floors Victory Points at 0", () => {
    let game = withMonster(shopping(["card.evacuation-orders-2"], 3), 1, { vp: 4 });
    game = withMonster(game, 2, { vp: 0 });
    const after = buy(game);
    expect(monster(after, 1).vp).toBe(0);
    expect(monster(after, 2).vp).toBe(0);
    conserved(after);
  });

  it("Fire Blast deals 2 damage to all others without a Yield or Tokyo entry", () => {
    let game = withMonster(shopping(["card.fire-blast"], 3), 1, { place: "city" });
    game = withMonster(game, 2, { place: "city", life: 2 });
    const after = buy(game);
    expect(monster(after, 0).place).toBe("outside");
    expect(monster(after, 1).life).toBe(8);
    expect(monster(after, 2).eliminated).toBe(true);
    expect(monster(after, 0).vp).toBe(0);
    expect(after.prompt).toBeNull();
    expect(monster(after, 0).place).toBe("outside");
    conserved(after);
  });

  it("Gas Refinery gives +2 Victory Points and deals 3 damage to all others", () => {
    const after = buy(shopping(["card.gas-refinery"], 3));
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 1).life).toBe(7);
    expect(monster(after, 2).life).toBe(7);
    conserved(after);
  });

  it("Heal restores 2 Life, capped at maximum Life, even in Tokyo", () => {
    const game = withMonster(shopping(["card.heal"]), 0, { life: 6, place: "city" });
    const after = buy(game);
    expect(monster(after, 0).life).toBe(8);
    expect(monster(after, 0).place).toBe("city");
    conserved(after);
  });

  it("Jet Fighters gives +5 Victory Points and deals 4 damage to the buyer", () => {
    const after = buy(shopping(["card.jet-fighters"]));
    expect(monster(after, 0).vp).toBe(5);
    expect(monster(after, 0).life).toBe(6);
    conserved(after);
  });

  it("National Guard gives +2 Victory Points and deals 2 damage to the buyer", () => {
    const after = buy(shopping(["card.national-guard"]));
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 0).life).toBe(8);
    conserved(after);
  });

  it("Nuclear Power Plant gives +2 Victory Points and heals 3, capped at maximum Life", () => {
    const game = withMonster(shopping(["card.nuclear-power-plant"]), 0, { life: 9 });
    const after = buy(game);
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 0).life).toBe(10);
    conserved(after);
  });

  it("Skyscraper gives +4 Victory Points", () => {
    const after = buy(shopping(["card.skyscraper"]));
    expect(monster(after, 0).vp).toBe(4);
    conserved(after);
  });

  it("does not crown a purchase that reaches 20 Victory Points until end of turn", () => {
    let game = withMonster(shopping(["card.skyscraper"]), 0, { vp: 19 });
    game = buy(game);
    expect(monster(game, 0).vp).toBe(23);
    expect(game.result).toBeNull();
    expect(game.phase).toBe("buying");

    game = step(game, { type: "endTurn", seat: 0 }, PACK, fixedRng);
    expect(game.result?.winnerSeat).toBe(0);
  });

  it("Tanks gives +4 Victory Points and deals 3 damage to the buyer", () => {
    const after = buy(shopping(["card.tanks"]));
    expect(monster(after, 0).vp).toBe(4);
    expect(monster(after, 0).life).toBe(7);
    conserved(after);
  });

  it("Vast Storm gives +2 Victory Points and each other Monster loses half its Energy, rounded down", () => {
    let game = withMonster(shopping(["card.vast-storm"], 3), 1, { energy: 7 });
    game = withMonster(game, 2, { energy: 1 });
    const after = buy(game);
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 1).energy).toBe(4);
    expect(monster(after, 2).energy).toBe(1);
    conserved(after);
  });
});

describe("Card conservation", () => {
  it("keeps deck + Shop + discard + keeps at 22 through repeated buys and sweeps", () => {
    let game = shopping([]);
    conserved(game);

    for (let index = 0; index < 40; index += 1) {
      const slot = game.shop.findIndex((id) => id !== null);
      if (slot < 0) {
        break;
      }
      game = withMonster(game, 0, { energy: 100 });
      if (index % 3 === 2) {
        game = step(game, { type: "sweep", seat: 0 }, PACK, fixedRng);
      } else {
        game = buy(game, slot);
      }
      conserved(game);
    }
  });
});
