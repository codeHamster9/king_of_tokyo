import { describe, expect, it } from "vitest";
import type { CardDefinition, Command, ContentPack, GameState } from "../src/index.js";
import { createGame, diceCount, effectiveCardCost, step, throwsPerTurn } from "../src/index.js";
import {
  firstSeatRng,
  MONSTER_IDS,
  monster,
  newGame,
  pack,
  seats,
  withMonster,
} from "./helpers.js";

const rng = firstSeatRng;

/** Patches a fresh Game into the buying step without spending dice. */
function buying(game: GameState = newGame()): GameState {
  return { ...game, phase: "buying", dice: [], rollsUsed: 1, prompt: null };
}

function buy(game: GameState, slot: number, seat = game.turn.seat, content = pack): GameState {
  return step(game, { type: "buy", seat, slot } as Command, content, rng);
}

function sweep(game: GameState, seat = game.turn.seat, content = pack): GameState {
  return step(game, { type: "sweep", seat } as Command, content, rng);
}

function card(
  id: string,
  effects: CardDefinition["effects"],
  cost = 1,
  kind: CardDefinition["kind"] = "discard",
): CardDefinition {
  return { id, cost, kind, effects };
}

function shopPack(cards: readonly CardDefinition[]): ContentPack {
  return { id: "shop-fixture", monsters: pack.monsters, cards };
}

function gameWith(content: ContentPack, count = 2): GameState {
  return createGame(seats(...MONSTER_IDS.slice(0, count)), content, rng);
}

function aliveShop(game: GameState): string[] {
  return game.shop.filter((id): id is string => id !== null);
}

function conserved(game: GameState, total: number): void {
  const kept = game.monsters.reduce((count, candidate) => count + candidate.keeps.length, 0);
  expect(game.deck.length + aliveShop(game).length + game.discard.length + kept).toBe(total);
}

describe("Shop purchases", () => {
  it("buys an occupied slot in the buying phase, pays its cost, and resolves a Discard card", () => {
    const game = withMonster(buying(), 0, { energy: 5 });
    const cardId = game.shop[0];
    expect(cardId).not.toBeNull();

    const after = buy(game, 0);

    expect(monster(after, 0).energy).toBe(4);
    expect(monster(after, 0).vp).toBe(1);
    expect(monster(after, 0).keeps).toEqual([]);
    expect(after.discard).toContain(cardId);
    expect(after.phase).toBe("buying");
  });

  it("keeps a Keep card with the Monster and applies its max Life and heal", () => {
    const game = withMonster(buying(), 0, { energy: 5, life: 8 });
    const keepId = game.shop[1];
    expect(keepId).toBe("fixture.keep.max-life");

    const after = buy(game, 1);

    expect(monster(after, 0).keeps).toEqual([keepId]);
    expect(monster(after, 0).maxLife).toBe(12);
    expect(monster(after, 0).life).toBe(10);
    expect(after.discard).not.toContain(keepId);
  });

  it("rejects a purchase with insufficient Energy and leaves the Game untouched", () => {
    const game = withMonster(buying(), 0, { energy: 0 });
    expect(buy(game, 0)).toBe(game);
  });

  it("rejects a wrong phase, a wrong Seat, a bad slot, and an empty slot", () => {
    const game = withMonster(buying(), 0, { energy: 50 });
    const awaitingRoll = newGame();
    expect(buy(awaitingRoll, 0)).toBe(awaitingRoll);
    expect(buy(game, 0, 1)).toBe(game);
    expect(buy(game, -1)).toBe(game);
    expect(buy(game, 3)).toBe(game);
    expect(buy(game, 1.5)).toBe(game);
    expect(buy(game, 2)).toBe(game); // the fixture only fills two slots
  });

  it("replaces a bought slot from the deck immediately, shrinking it when the deck is empty", () => {
    const game = withMonster(buying(), 0, { energy: 50 });
    const first = buy(game, 0);
    expect(first.deck).toEqual([]);
    expect(first.shop[0]).toBeNull();
    expect(first.shop[1]).toBe("fixture.keep.max-life");

    const second = buy(first, 1);
    expect(second.shop[1]).toBeNull();
    expect(second.shop).toEqual([null, null, null]);
  });
});

describe("Sweep", () => {
  it("costs 2 Energy, discards the Shop, and reveals the next three cards", () => {
    const content = shopPack([
      card("card.a", [{ type: "gainVp", amount: 1 }]),
      card("card.b", [{ type: "gainVp", amount: 1 }]),
      card("card.c", [{ type: "gainVp", amount: 1 }]),
      card("card.d", [{ type: "gainVp", amount: 1 }]),
      card("card.e", [{ type: "gainVp", amount: 1 }]),
      card("card.f", [{ type: "gainVp", amount: 1 }]),
    ]);
    const game = withMonster(buying(gameWith(content)), 0, { energy: 5 });
    const firstShop = aliveShop(game);
    expect(firstShop).toHaveLength(3);

    const after = sweep(game, 0, content);

    expect(monster(after, 0).energy).toBe(3);
    expect(after.deck).toEqual([]);
    expect(aliveShop(after)).toHaveLength(3);
    expect(aliveShop(after).some((id) => firstShop.includes(id))).toBe(false);
    for (const id of firstShop) {
      expect(after.discard).toContain(id);
    }
    conserved(after, content.cards.length);
  });

  it("is illegal with less than 2 Energy or an empty Shop", () => {
    const content = shopPack([
      card("card.a", [{ type: "gainVp", amount: 1 }]),
      card("card.b", [{ type: "gainVp", amount: 1 }]),
      card("card.c", [{ type: "gainVp", amount: 1 }]),
    ]);
    const poor = withMonster(buying(gameWith(content)), 0, { energy: 1 });
    expect(sweep(poor, 0, content)).toBe(poor);

    const emptyShop: GameState = { ...poor, shop: [null, null, null] };
    expect(sweep(emptyShop, 0, content)).toBe(emptyShop);
  });

  it("with a dry deck discards what is left and leaves the Shop empty", () => {
    const content = shopPack([
      card("card.a", [{ type: "gainVp", amount: 1 }]),
      card("card.b", [{ type: "gainVp", amount: 1 }]),
      card("card.c", [{ type: "gainVp", amount: 1 }]),
      card("card.d", [{ type: "gainVp", amount: 1 }]),
    ]);
    const game = withMonster(buying(gameWith(content)), 0, { energy: 10 });
    const firstShop = aliveShop(game);

    const after = sweep(game, 0, content);
    expect(after.deck).toEqual([]);
    expect(aliveShop(after)).toHaveLength(1);
    for (const id of firstShop) {
      expect(after.discard).toContain(id);
    }

    const last = sweep(after, 0, content);
    expect(last.shop).toEqual([null, null, null]);
    expect(sweep(last, 0, content)).toBe(last);
    conserved(last, content.cards.length);
  });
});

describe("Deck exhaustion", () => {
  it("never reshuffles: the Shop shrinks to nothing and blocks buy and sweep", () => {
    const content = shopPack([
      card("card.a", [{ type: "gainVp", amount: 1 }]),
      card("card.b", [{ type: "gainVp", amount: 1 }]),
      card("card.c", [{ type: "gainVp", amount: 1 }]),
    ]);
    let game = withMonster(buying(gameWith(content)), 0, { energy: 100 });
    expect(aliveShop(game)).toHaveLength(3);
    expect(game.deck).toEqual([]);

    for (const slot of [0, 1, 2]) {
      game = buy(game, slot, 0, content);
      conserved(game, content.cards.length);
      expect(game.shop[slot]).toBeNull();
    }

    expect(aliveShop(game)).toEqual([]);
    expect(buy(game, 0, 0, content)).toBe(game);
    expect(sweep(game, 0, content)).toBe(game);
    expect(game.discard).toHaveLength(3);
  });

  it("does not recycle the discard pile", () => {
    const content = shopPack([card("card.a", [{ type: "gainVp", amount: 1 }])]);
    let game = withMonster(buying(gameWith(content)), 0, { energy: 100 });
    game = buy(game, 0, 0, content);
    expect(game.deck).toEqual([]);
    expect(game.shop).toEqual([null, null, null]);
    expect(game.discard).toEqual(["card.a"]);
    expect(buy(game, 0, 0, content)).toBe(game);
  });
});

describe("Card damage", () => {
  const blast = shopPack([card("card.blast", [{ type: "damageAllOthers", amount: 2 }], 1)]);
  const selfHarm = shopPack([card("card.self-harm", [{ type: "damageSelf", amount: 4 }], 1)]);

  it("is not an Attack: no Yield prompt and no Tokyo entry", () => {
    let game = buying(gameWith(blast, 3));
    game = withMonster(game, 1, { place: "city" });
    game = withMonster(game, 2, { place: "city", life: 1 });
    game = withMonster(game, 0, { energy: 5 });

    const after = buy(game, 0, 0, blast);

    expect(monster(after, 0).place).toBe("outside");
    expect(monster(after, 1).life).toBe(8);
    expect(monster(after, 2).eliminated).toBe(true);
    expect(monster(after, 2).place).toBe("outside");
    expect(after.prompt).toBeNull();
    expect(after.phase).toBe("buying");
    expect(monster(after, 0).place).toBe("outside");
  });

  it("can eliminate the buyer; Keep cards go to the discard pile and the Turn ends", () => {
    let game = buying(gameWith(selfHarm, 3));
    game = withMonster(game, 0, {
      energy: 5,
      life: 3,
      keeps: ["fixture.keep.max-life"],
      vp: 21,
    });

    const after = buy(game, 0, 0, selfHarm);

    expect(monster(after, 0).eliminated).toBe(true);
    expect(monster(after, 0).keeps).toEqual([]);
    expect(after.discard).toContain("fixture.keep.max-life");
    expect(after.discard).toContain("card.self-harm");
    expect(after.result).toBeNull(); // 20 VP is checked at end of turn, and a dead Monster wins nothing
    expect(after.turn.seat).toBe(1);
    expect(after.phase).toBe("awaitingRoll");
    conserved(after, selfHarm.cards.length + 1);
  });

  it("crowns the last Monster standing immediately when a purchase kills the rest", () => {
    let game = buying(gameWith(blast, 2));
    game = withMonster(game, 1, { life: 1 });
    game = withMonster(game, 0, { energy: 5 });

    const after = buy(game, 0, 0, blast);

    expect(monster(after, 1).eliminated).toBe(true);
    expect(after.phase).toBe("ended");
    expect(after.result?.winnerSeat).toBe(0);
  });

  it("lets Armor Plating reduce each card damage instance by 1", () => {
    const content: ContentPack = {
      ...blast,
      cards: [
        ...blast.cards,
        {
          id: "fixture.armor",
          cost: 1,
          kind: "keep",
          effects: [{ type: "damageReduction", amount: 1 }],
        },
      ],
    };
    let game = buying(gameWith(content, 3));
    game = withMonster(game, 1, { keeps: ["fixture.armor"] });
    game = withMonster(game, 0, { energy: 5 });
    game = { ...game, shop: ["card.blast", "fixture.armor", null], deck: [] };

    const after = buy(game, 0, 0, content);
    expect(monster(after, 1).life).toBe(9);
    expect(monster(after, 2).life).toBe(8);
  });
});

describe("Acting Monster selectors", () => {
  const content = shopPack([
    card("card.extra-head", [{ type: "diceCount", amount: 1 }], 1, "keep"),
    card("card.extra-head-2", [{ type: "diceCount", amount: 1 }], 1, "keep"),
    card("card.extra-head-3", [{ type: "diceCount", amount: 1 }], 1, "keep"),
    card("card.brain", [{ type: "rerolls", amount: 1 }], 1, "keep"),
  ]);

  it("exposes the dice pool size, capped at eight, and the throws per turn", () => {
    const plain = newGame();
    expect(diceCount(plain, 0, content)).toBe(6);
    expect(throwsPerTurn(plain, 0, content)).toBe(3);

    const oneHead = withMonster(plain, 0, { keeps: ["card.extra-head"] });
    expect(diceCount(oneHead, 0, content)).toBe(7);

    const capped = withMonster(plain, 0, {
      keeps: ["card.extra-head", "card.extra-head-2", "card.extra-head-3"],
    });
    expect(diceCount(capped, 0, content)).toBe(8);

    const brain = withMonster(plain, 0, { keeps: ["card.extra-head", "card.brain"] });
    expect(diceCount(brain, 0, content)).toBe(7);
    expect(throwsPerTurn(brain, 0, content)).toBe(4);
  });
});

describe("Alien Metabolism", () => {
  it("reduces a future purchase by 1 Energy, floored at 0", () => {
    const content = shopPack([
      card("card.metabolism", [{ type: "costDelta", amount: -1 }], 3, "keep"),
      card("card.free", [{ type: "gainVp", amount: 1 }], 0),
      card("card.cheap", [{ type: "gainVp", amount: 1 }], 2),
    ]);
    let game = buying(gameWith(content));
    game = withMonster(game, 0, { energy: 3 });
    // Sort the shop so each purchase is unambiguous.
    game = { ...game, shop: ["card.metabolism", "card.cheap", "card.free"] };

    const withMetabolism = buy(game, 0, 0, content);
    expect(monster(withMetabolism, 0).energy).toBe(0);
    expect(monster(withMetabolism, 0).keeps).toEqual(["card.metabolism"]);
    expect(effectiveCardCost(withMetabolism, 0, "card.cheap", content)).toBe(1);

    const reduced = withMonster(withMetabolism, 0, { energy: 1 });
    const afterCheap = buy(reduced, 1, 0, content);
    expect(monster(afterCheap, 0).energy).toBe(0);

    expect(effectiveCardCost(afterCheap, 0, "card.free", content)).toBe(0);
  });
});
