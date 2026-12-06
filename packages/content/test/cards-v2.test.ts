import type { ContentPack, Face, GameSeat, GameState, MonsterState, Rng } from "@kot/engine";
import { createGame, diceCount, step, throwsPerTurn } from "@kot/engine";
import { describe, expect, it } from "vitest";
import { BASE_V2 } from "../src/index.js";

const PACK: ContentPack = BASE_V2;
const fixedRng: Rng = { nextInt: () => 0 };
const FACE_ORDER: readonly Face[] = ["1", "2", "3", "heart", "energy", "smash"];

function seats(count: number): GameSeat[] {
  return PACK.monsters.slice(0, count).map((monster, seat) => ({ seat, monsterId: monster.id }));
}

function game(count = 3): GameState {
  return createGame(seats(count), PACK, fixedRng);
}

function monster(game: GameState, seat: number): MonsterState {
  const found = game.monsters.find((candidate) => candidate.seat === seat);
  if (found === undefined) {
    throw new Error(`no Monster at seat ${seat}`);
  }
  return found;
}

function withMonster(game: GameState, seat: number, patch: Partial<MonsterState>): GameState {
  return {
    ...game,
    monsters: game.monsters.map((current) =>
      current.seat === seat ? { ...current, ...patch } : current,
    ),
  };
}

/**
 * Puts the named cards in the Shop, empties the deck behind them, and puts the
 * acting Seat into the buying step with the given Energy.
 */
function shopping(cardIds: readonly string[], base: GameState = game(), energy = 30): GameState {
  const ordered = [
    ...cardIds,
    ...PACK.cards.map((card) => card.id).filter((id) => !cardIds.includes(id)),
  ];
  return {
    ...base,
    phase: "buying",
    dice: [],
    rollsUsed: 1,
    prompt: null,
    decisions: [],
    yieldLeaves: [],
    yieldVacated: [],
    turn: { seat: 0, number: 1 },
    shop: [ordered[0] ?? null, ordered[1] ?? null, ordered[2] ?? null],
    deck: ordered.slice(3),
    discard: [],
    monsters: base.monsters.map((current) =>
      current.seat === 0 ? { ...current, energy } : current,
    ),
  };
}

function buy(game: GameState, slot = 0, energy?: number): GameState {
  return step(
    game,
    energy === undefined ? { type: "buy", seat: 0, slot } : { type: "buy", seat: 0, slot, energy },
    PACK,
    fixedRng,
  );
}

function sweep(game: GameState, seat = 0): GameState {
  return step(game, { type: "sweep", seat }, PACK, fixedRng);
}

function endTurn(game: GameState, seat = game.turn.seat): GameState {
  return step(game, { type: "endTurn", seat }, PACK, fixedRng);
}

function roll(game: GameState, faces: readonly Face[]): GameState {
  return step(game, { type: "roll", seat: game.turn.seat, reroll: [] }, PACK, scripted(faces));
}

function reroll(game: GameState, indices: readonly number[], faces: readonly Face[]): GameState {
  return step(game, { type: "roll", seat: game.turn.seat, reroll: indices }, PACK, scripted(faces));
}

function commit(game: GameState): GameState {
  return step(game, { type: "commitRoll", seat: game.turn.seat }, PACK, fixedRng);
}

function answer(game: GameState, seat: number, choice: "stay" | "leave"): GameState {
  if (game.prompt === null) {
    throw new Error("no prompt to answer");
  }
  return step(
    game,
    { type: "answerPrompt", seat, promptId: game.prompt.id, choice },
    PACK,
    fixedRng,
  );
}

function scripted(faces: readonly Face[]): Rng {
  let index = 0;
  return {
    nextInt(maxExclusive) {
      const face = faces[index];
      index += 1;
      if (face === undefined) {
        throw new Error("scripted RNG exhausted");
      }
      const value = FACE_ORDER.indexOf(face);
      if (value < 0 || value >= maxExclusive) {
        throw new Error(`face ${face} is outside 0..${maxExclusive}`);
      }
      return value;
    },
  };
}

function conserved(game: GameState): void {
  const kept = game.monsters.reduce((count, candidate) => count + candidate.keeps.length, 0);
  const shop = game.shop.filter((card) => card !== null).length;
  expect(game.deck.length + shop + game.discard.length + kept).toBe(66);
}

function effectTypes(cardId: string): Set<string> {
  const card = PACK.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) {
    throw new Error(`missing card "${cardId}"`);
  }
  const found = new Set<string>();
  const visit = (effects: typeof card.effects): void => {
    for (const effect of effects) {
      found.add(effect.type);
      if (effect.type === "trigger" || effect.type === "activated") {
        visit(effect.effects);
      }
    }
  };
  visit(card.effects);
  return found;
}

const INERT = PACK.cards.filter((card) => {
  const types = effectTypes(card.id);
  return ["trigger", "activated", "token", "special"].some((type) => types.has(type));
});

describe("v2.0 Discard cards", () => {
  it("Apartment Building scores 3 Victory Points", () => {
    const after = buy(shopping(["card.apartment-building"]));
    expect(monster(after, 0).vp).toBe(3);
    expect(monster(after, 0).energy).toBe(25);
    expect(after.discard).toContain("card.apartment-building");
    conserved(after);
  });

  it("Commuter Train scores 2 Victory Points", () => {
    const after = buy(shopping(["card.commuter-train"]));
    expect(monster(after, 0).vp).toBe(2);
    expect(after.discard).toContain("card.commuter-train");
  });

  it("Corner Store scores 1 Victory Point", () => {
    const after = buy(shopping(["card.corner-store"]));
    expect(monster(after, 0).vp).toBe(1);
    expect(after.discard).toContain("card.corner-store");
  });

  it("Death from Above yields Tokyo, then enters City and scores entry", () => {
    let base = game(5);
    base = withMonster(base, 1, { place: "city" });
    base = withMonster(base, 2, { place: "bay" });

    const after = buy(shopping(["card.death-from-above"], base));

    expect(monster(after, 0).vp).toBe(3);
    expect(monster(after, 0).place).toBe("city");
    expect(monster(after, 1).place).toBe("outside");
    expect(monster(after, 2).place).toBe("outside");
    expect(after.prompt).toBeNull();
    expect(after.phase).toBe("buying");
    conserved(after);
  });

  it("Death from Above scores no entry when it is already in Tokyo", () => {
    let base = game(5);
    base = withMonster(base, 0, { place: "city" });
    base = withMonster(base, 1, { place: "bay" });

    const after = buy(shopping(["card.death-from-above"], base));

    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 0).place).toBe("city");
    expect(monster(after, 1).place).toBe("outside");
  });

  it("Death from Above grants the Duel entry reward instead of Victory Points", () => {
    let base = game(2);
    base = withMonster(base, 1, { place: "city" });

    const after = buy(shopping(["card.death-from-above"], base, 10));

    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 0).place).toBe("city");
    expect(monster(after, 0).energy).toBe(6);
  });

  it("Energize gains 9 Energy", () => {
    const after = buy(shopping(["card.energize"]));
    expect(monster(after, 0).energy).toBe(31);
    expect(after.discard).toContain("card.energize");
  });

  it.each(["card.evacuation-orders-1", "card.evacuation-orders-2"])(
    "%s makes every other Monster lose 5 Victory Points, floored at 0",
    (cardId) => {
      let base = game(3);
      base = withMonster(base, 1, { vp: 6 });
      base = withMonster(base, 2, { vp: 2 });

      const after = buy(shopping([cardId], base));

      expect(monster(after, 0).vp).toBe(0);
      expect(monster(after, 1).vp).toBe(1);
      expect(monster(after, 2).vp).toBe(0);
      expect(after.discard).toContain(cardId);
    },
  );

  it("Fire Blast is card damage: both Tokyo and Outside lose Life, nothing yields", () => {
    let base = game(3);
    base = withMonster(base, 1, { place: "city" });
    base = withMonster(base, 2, { place: "outside" });

    const after = buy(shopping(["card.fire-blast"], base));

    expect(monster(after, 1).life).toBe(8);
    expect(monster(after, 2).life).toBe(8);
    expect(monster(after, 0).place).toBe("outside");
    expect(after.prompt).toBeNull();
    expect(after.phase).toBe("buying");
  });

  it("Gas Refinery scores 2 and deals 3 to every other Monster", () => {
    const after = buy(shopping(["card.gas-refinery"]));
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 1).life).toBe(7);
    expect(monster(after, 2).life).toBe(7);
  });

  it("Heal restores 2 Life, capped at maximum", () => {
    let base = game();
    base = withMonster(base, 0, { life: 6 });
    expect(monster(buy(shopping(["card.heal"], base)), 0).life).toBe(8);

    let full = game();
    full = withMonster(full, 0, { life: 10 });
    expect(monster(buy(shopping(["card.heal"], full)), 0).life).toBe(10);
  });

  it("High Altitude Bombing damages every Monster including the buyer", () => {
    let base = game(3);
    base = withMonster(base, 0, { life: 2 });

    const after = buy(shopping(["card.high-altitude-bombing"], base));

    expect(monster(after, 0).eliminated).toBe(true);
    expect(monster(after, 0).keeps).toEqual([]);
    expect(monster(after, 1).life).toBe(7);
    expect(monster(after, 2).life).toBe(7);
    expect(after.discard).toContain("card.high-altitude-bombing");
    expect(after.turn.seat).toBe(1);
    conserved(after);
  });

  it("Jet Fighters scores 5 and takes 4 damage, reduced by Armor Plating", () => {
    let base = game();
    base = withMonster(base, 0, { life: 10 });

    const plain = buy(shopping(["card.jet-fighters"], base));
    expect(monster(plain, 0).vp).toBe(5);
    expect(monster(plain, 0).life).toBe(6);

    let armored = game();
    armored = withMonster(armored, 0, { keeps: ["card.armor-plating"] });
    const reduced = buy(shopping(["card.jet-fighters"], armored));
    expect(monster(reduced, 0).life).toBe(7);
  });

  it("National Guard scores 2 and takes 2 damage", () => {
    const after = buy(shopping(["card.national-guard"]));
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 0).life).toBe(8);
  });

  it("Nuclear Power Plant scores 2 and heals 3", () => {
    let base = game();
    base = withMonster(base, 0, { life: 5 });
    const after = buy(shopping(["card.nuclear-power-plant"], base));
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 0).life).toBe(8);
  });

  it("Skyscraper scores 4 Victory Points", () => {
    expect(monster(buy(shopping(["card.skyscraper"])), 0).vp).toBe(4);
  });

  it("Tanks scores 4 and takes 3 damage", () => {
    const after = buy(shopping(["card.tanks"]));
    expect(monster(after, 0).vp).toBe(4);
    expect(monster(after, 0).life).toBe(7);
  });

  it("Vast Storm scores 2 and drains each other Monster's Energy", () => {
    let base = game(3);
    base = withMonster(base, 1, { energy: 5 });
    base = withMonster(base, 2, { energy: 1 });

    const after = buy(shopping(["card.vast-storm"], base));

    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 1).energy).toBe(3);
    expect(monster(after, 2).energy).toBe(1);
  });

  it("eliminates the buyer and discards its Keeps when self-damage is lethal", () => {
    let base = game(3);
    base = withMonster(base, 0, { life: 2 });
    base = shopping(["card.jet-fighters", "card.armor-plating"], base, 20);
    base = buy(base, 1);
    expect(monster(base, 0).keeps).toEqual(["card.armor-plating"]);

    const after = buy(base, 0);

    expect(monster(after, 0).eliminated).toBe(true);
    expect(monster(after, 0).keeps).toEqual([]);
    expect(after.discard).toContain("card.armor-plating");
    expect(after.discard).toContain("card.jet-fighters");
    expect(after.result).toBeNull();
    expect(after.turn.seat).toBe(1);
    conserved(after);
  });

  it("leaves the Game untouched when the buyer cannot afford the card", () => {
    const base = shopping(["card.skyscraper"], game(), 0);
    expect(buy(base)).toBe(base);
    conserved(base);
  });
});

describe("v2.0 Keep cards", () => {
  it("Alien Metabolism makes the next purchase cost 1 less", () => {
    const base = shopping(["card.alien-metabolism", "card.solar-powered"], game(), 3);
    let after = buy(base);
    expect(monster(after, 0).energy).toBe(0);
    expect(monster(after, 0).keeps).toEqual(["card.alien-metabolism"]);

    after = withMonster(after, 0, { energy: 2 });
    after = buy(after, 1);
    expect(monster(after, 0).energy).toBe(1);
  });

  it("Armor Plating reduces each card damage instance by 1", () => {
    let base = game(3);
    base = withMonster(base, 1, { keeps: ["card.armor-plating"] });

    const after = buy(shopping(["card.fire-blast"], base));

    expect(monster(after, 1).life).toBe(9);
    expect(monster(after, 2).life).toBe(8);
  });

  it("Background Dweller rerolls 3s without spending a throw", () => {
    let base = buy(shopping(["card.background-dweller"]));
    base = {
      ...base,
      phase: "awaitingRoll",
      rollsUsed: 1,
      dice: ["3", "3", "3", "1", "1", "1"],
      shop: [null, null, null],
    } as GameState;

    const after = reroll(base, [0, 1, 2], ["2", "2", "2"]);

    expect(after.rollsUsed).toBe(1);
    expect(after.dice).toEqual(["2", "2", "2", "1", "1", "1"]);
  });

  it("Burrowing adds 1 damage while in Tokyo", () => {
    let base = buy(shopping(["card.burrowing"]));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = withMonster(base, 0, { place: "city" });

    const after = commit(roll(base, ["smash", "1", "1", "1", "1", "1"]));

    expect(monster(after, 1).life).toBe(8);
  });

  it("Even Bigger raises the maximum and heals 2", () => {
    let base = game();
    base = withMonster(base, 0, { life: 8 });

    const after = buy(shopping(["card.even-bigger"], base));

    expect(monster(after, 0).maxLife).toBe(12);
    expect(monster(after, 0).life).toBe(10);
  });

  it("both Extra Head copies stack dice, capped at eight", () => {
    let base = shopping(["card.extra-head-1", "card.extra-head-2"], game(), 20);
    base = buy(base, 0);
    expect(diceCount(base, 0, PACK)).toBe(7);

    base = buy(base, 1);
    expect(diceCount(base, 0, PACK)).toBe(8);
    expect(monster(base, 0).keeps).toEqual(["card.extra-head-1", "card.extra-head-2"]);
  });

  it("Giant Brain grants a fourth throw", () => {
    const after = buy(shopping(["card.giant-brain"]));
    expect(throwsPerTurn(after, 0, PACK)).toBe(4);
  });

  it("Jets takes no damage when its owner yields Tokyo", () => {
    let base = buy(shopping(["card.jets"]));
    // Seat 0 now holds Tokyo; Seat 1 attacks from Outside.
    base = withMonster(base, 0, { place: "city", life: 10 });
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], turn: { seat: 1, number: 2 } };

    let after = commit(roll(base, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(after, 0).life).toBe(10);
    expect(after.prompt).toMatchObject({ seat: 0, wounds: 2 });

    after = answer(after, 0, "leave");
    expect(monster(after, 0).life).toBe(10);
    expect(monster(after, 0).place).toBe("outside");
    expect(monster(after, 1).place).toBe("city");
  });

  it("Jets only waives an Attack, never card damage", () => {
    let base = game(3);
    base = withMonster(base, 1, { keeps: ["card.jets"] });

    const after = buy(shopping(["card.fire-blast"], base));

    expect(monster(after, 1).life).toBe(8);
    expect(after.prompt).toBeNull();
  });

  it("Battery Monster loads the reserve, matches it, and pays out each turn", () => {
    let base = buy(shopping(["card.battery-monster"], game(2)), 0, 2);
    expect(monster(base, 0).energy).toBe(25);
    expect(monster(base, 0).energyBank).toEqual({
      cardId: "card.battery-monster",
      energy: 4,
      perTurn: 2,
    });

    base = { ...base, phase: "buying" };
    base = endTurn(base, 0);
    base = { ...base, phase: "buying" };
    base = endTurn(base, 1);

    expect(monster(base, 0).energy).toBe(27);
    expect(monster(base, 0).energyBank?.energy).toBe(2);
    conserved(base);
  });

  it("Nova Breath makes an Attack hit every other Monster", () => {
    let base = buy(shopping(["card.nova-breath"]));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = withMonster(base, 1, { place: "city" });
    base = withMonster(base, 2, { place: "outside" });

    const after = commit(roll(base, ["smash", "smash", "1", "1", "1", "1"]));

    expect(monster(after, 1).life).toBe(8);
    expect(monster(after, 2).life).toBe(8);
  });

  it("Regeneration adds 1 to a heart heal", () => {
    let base = buy(shopping(["card.regeneration"]));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = withMonster(base, 0, { life: 5 });

    const after = commit(roll(base, ["heart", "heart", "1", "1", "1", "1"]));
    expect(monster(after, 0).life).toBe(8);
  });

  it("Spiked Tail adds 1 damage to an Attack", () => {
    let base = buy(shopping(["card.spiked-tail"]));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = withMonster(base, 1, { place: "city" });

    const after = commit(roll(base, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(after, 1).life).toBe(7);
  });

  it("Urbavore adds 1 damage when attacking from Tokyo", () => {
    let base = buy(shopping(["card.urbavore"]));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = withMonster(base, 0, { place: "city" });

    const after = commit(roll(base, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(after, 1).life).toBe(8);
  });
});

describe("the full base-v2 Shop", () => {
  it("refills a bought slot from the deck and conserves all 66 cards", () => {
    const base = shopping(["card.corner-store", "card.armor-plating"], game(2), 30);
    const after = buy(base);

    expect(after.discard).toContain("card.corner-store");
    expect(after.shop[0]).not.toBeNull();
    expect(after.shop[1]).toBe("card.armor-plating");
    conserved(after);
  });

  it("sweeps the whole deck without reshuffling and leaves the Shop empty", () => {
    let base = shopping([], game(2), 100);
    expect(base.deck.length + base.shop.filter((card) => card !== null).length).toBe(66);

    for (let index = 0; index < 22; index += 1) {
      base = sweep(base);
      conserved(base);
    }

    expect(base.deck).toEqual([]);
    expect(base.shop).toEqual([null, null, null]);
    expect(base.discard).toHaveLength(66);
    expect(monster(base, 0).energy).toBe(100 - 44);
    expect(sweep(base)).toBe(base);
    expect(buy(base, 0)).toBe(base);
  });

  it("shrinks the Shop when the deck is dry", () => {
    let base = shopping(["card.corner-store"], game(2), 100);
    base = { ...base, deck: [], discard: [...base.deck] };
    base = buy(base);
    expect(base.deck).toEqual([]);
    expect(base.shop[0]).toBeNull();
    conserved(base);
  });
});

describe("v2.1 cards stay inert", () => {
  it.each(INERT.map((card) => [card.id, card.kind] as const))(
    "%s is bought but does nothing yet",
    (cardId, kind) => {
      const base = shopping([cardId], game(), 30);
      let prepared = withMonster(base, 0, { life: 5 });
      prepared = withMonster(prepared, 1, { place: "city" });
      const before = prepared;

      const after = buy(prepared);

      if (kind === "keep") {
        expect(monster(after, 0).keeps).toEqual([cardId]);
        expect(after.discard).not.toContain(cardId);
      } else {
        expect(monster(after, 0).keeps).toEqual([]);
        expect(after.discard).toContain(cardId);
      }
      expect(monster(after, 0).energy).toBe(
        30 - (PACK.cards.find((c) => c.id === cardId)?.cost ?? 0),
      );
      for (const seat of [1, 2]) {
        expect(monster(after, seat)).toEqual(monster(before, seat));
      }
      expect(monster(after, 0).vp).toBe(0);
      expect(monster(after, 0).life).toBe(5);
      expect(monster(after, 0).maxLife).toBe(10);
      expect(after.prompt).toBeNull();
      expect(after.decisions).toEqual([]);
      expect(after.phase).toBe("buying");
      expect(after.turn.seat).toBe(0);
      conserved(after);
    },
  );

  it("does not resolve Burrowing's yield trigger", () => {
    let base = buy(shopping(["card.burrowing"], game(3)));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = withMonster(base, 0, { place: "city" });
    base = withMonster(base, 1, { place: "outside" });
    base = { ...base, turn: { seat: 1, number: 2 } };

    let after = commit(roll(base, ["smash", "1", "1", "1", "1", "1"]));
    after = answer(after, 0, "leave");

    expect(monster(after, 0).life).toBe(9);
    expect(monster(after, 1).life).toBe(10);
  });

  it("does not resolve Urbavore's start-of-turn trigger", () => {
    let base = buy(shopping(["card.urbavore"], game(3)));
    base = withMonster(base, 0, { place: "city" });
    for (const seat of [0, 1, 2]) {
      base = { ...base, phase: "buying" };
      base = endTurn(base, seat);
    }

    expect(monster(base, 0).vp).toBe(2);
  });

  it("does not resolve a start-of-turn trigger", () => {
    let base = buy(shopping(["card.acid-attack"], game(2)));
    base = { ...base, phase: "buying" };
    base = endTurn(base, 0);
    base = { ...base, phase: "buying" };
    base = endTurn(base, 1);

    expect(monster(base, 1).life).toBe(10);
  });

  it("does not resolve an on-attack trigger", () => {
    let base = buy(shopping(["card.alpha-monster"]));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = withMonster(base, 1, { place: "city" });

    const after = commit(roll(base, ["smash", "1", "1", "1", "heart", "energy"]));

    expect(monster(after, 0).vp).toBe(1);
  });

  it("does not resolve an end-of-turn trigger", () => {
    let base = buy(shopping(["card.rooting-for-the-underdog"], game(2)));
    base = { ...base, phase: "buying" };
    const after = endTurn(base, 0);
    expect(monster(after, 0).vp).toBe(0);
  });

  it("does not resolve a roll-pattern trigger", () => {
    let base = buy(shopping(["card.gourmet"]));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = withMonster(base, 1, { place: "city" });

    const after = commit(roll(base, ["1", "1", "1", "heart", "energy", "smash"]));
    expect(monster(after, 0).vp).toBe(1);
  });

  it("does not resolve a damage trigger", () => {
    let base = buy(shopping(["card.camouflage"], game(3)));
    base = { ...base, phase: "awaitingRoll", rollsUsed: 0, dice: [], shop: [null, null, null] };
    base = { ...base, turn: { seat: 1, number: 2 } };
    base = withMonster(base, 0, { place: "city" });

    const after = commit(roll(base, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(after, 0).life).toBe(8);
  });

  it("does not revive or keep cards on death", () => {
    let base = buy(shopping(["card.it-has-a-child"], game(3)));
    base = withMonster(base, 0, { life: 2, keeps: ["card.it-has-a-child"] });

    const after = buy({ ...base, shop: ["card.jet-fighters", null, null], deck: [] });

    expect(monster(after, 0).eliminated).toBe(true);
    expect(monster(after, 0).life).toBe(0);
    expect(monster(after, 0).keeps).toEqual([]);
  });

  it("does not grant an extra turn", () => {
    const after = buy(shopping(["card.frenzy"], game(3)));
    expect(after.turn.seat).toBe(0);
    expect(after.phase).toBe("buying");
  });
});
