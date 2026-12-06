import { FIXTURE_PACK } from "@kot/engine/testing";
import { describe, expect, it } from "vitest";
import type { ContentPack } from "../src/index.js";
import { createGame, createSeededRng, validateContentPack } from "../src/index.js";
import { firstSeatRng, MONSTER_IDS, pack, seats } from "./helpers.js";

describe("Content contract", () => {
  it("accepts the fixture pack", () => {
    expect(() => validateContentPack(FIXTURE_PACK)).not.toThrow();
  });

  it("stamps the pack id on the Game and starts every Monster at base values", () => {
    const game = createGame(seats("alienoid", "kraken"), pack, firstSeatRng);
    expect(game.contentPack).toBe("fixture-v1");
    for (const monster of game.monsters) {
      expect(monster.life).toBe(10);
      expect(monster.maxLife).toBe(10);
      expect(monster.vp).toBe(0);
      expect(monster.energy).toBe(0);
      expect(monster.place).toBe("outside");
      expect(monster.keeps).toEqual([]);
      expect(monster.eliminated).toBe(false);
    }
  });

  it("deals the pack into the Shop and keeps the rest in the deck", () => {
    const game = createGame(seats("alienoid", "kraken"), pack, firstSeatRng);
    const shop = game.shop.filter((card) => card !== null);
    expect(game.deck.length + shop.length).toBe(pack.cards.length);
    expect(game.shop).toHaveLength(3);
    expect(game.discard).toEqual([]);
  });

  it("uses the injected RNG for the first Seat", () => {
    const seat = createGame(seats(...MONSTER_IDS.slice(0, 3)), pack, {
      nextInt: () => 2,
    }).turn.seat;
    expect(seat).toBe(2);
  });

  it("rejects duplicate Monster ids", () => {
    const monster = pack.monsters[0];
    if (monster === undefined) {
      throw new Error("fixture pack needs a Monster");
    }
    const broken: ContentPack = { ...pack, monsters: [monster, monster] };
    expect(() => validateContentPack(broken)).toThrow(/duplicate Monster id/);
  });

  it("rejects duplicate Card ids", () => {
    const card = pack.cards[0];
    if (card === undefined) {
      throw new Error("fixture pack needs a Card");
    }
    const broken: ContentPack = { ...pack, cards: [card, card] };
    expect(() => validateContentPack(broken)).toThrow(/duplicate Card id/);
  });

  it("rejects an unknown effect primitive at runtime", () => {
    const broken = {
      ...pack,
      cards: [
        {
          id: "fixture.unknown",
          cost: 1,
          kind: "discard",
          effects: [{ type: "explode", amount: 1 }],
        },
      ],
    } as unknown as ContentPack;
    expect(() => validateContentPack(broken)).toThrow(/unknown effect primitive "explode"/);
  });

  it("rejects a card with no effects", () => {
    const empty = {
      ...pack,
      cards: [{ id: "fixture.empty", cost: 1, kind: "discard", effects: [] }],
    } as ContentPack;
    expect(() => validateContentPack(empty)).toThrow(/has no implementation/);
  });

  it("rejects a negative card cost or a malformed amount", () => {
    const negativeCost = {
      ...pack,
      cards: [{ id: "fixture.bad", cost: -1, kind: "discard", effects: [] }],
    } as ContentPack;
    expect(() => validateContentPack(negativeCost)).toThrow(/non-negative integer cost/);

    const negativeAmount = {
      ...pack,
      cards: [
        {
          id: "fixture.bad",
          cost: 1,
          kind: "discard",
          effects: [{ type: "gainVp", amount: -2 }],
        },
      ],
    } as unknown as ContentPack;
    expect(() => validateContentPack(negativeAmount)).toThrow(/needs a non-negative amount/);
  });

  it("accepts a Game of 2–6 Seats and rejects anything else", () => {
    expect(createGame(seats(...MONSTER_IDS.slice(0, 5)), pack, firstSeatRng).monsters).toHaveLength(
      5,
    );
    expect(createGame(seats(...MONSTER_IDS.slice(0, 6)), pack, firstSeatRng).monsters).toHaveLength(
      6,
    );
    expect(() => createGame(seats("alienoid"), pack, firstSeatRng)).toThrow(/2–6 Seats/);
    expect(() => createGame(seats(...MONSTER_IDS, "alienoid"), pack, firstSeatRng)).toThrow(
      /2–6 Seats/,
    );
  });

  it("rejects duplicate Seats and unknown Monsters", () => {
    expect(() =>
      createGame(
        [
          { seat: 0, monsterId: "alienoid" },
          { seat: 0, monsterId: "kraken" },
        ],
        pack,
        firstSeatRng,
      ),
    ).toThrow(/duplicate Seat/);

    expect(() => createGame(seats("not-a-monster", "kraken"), pack, firstSeatRng)).toThrow(
      /not in ContentPack/,
    );
  });
});

describe("Seeded RNG", () => {
  it("stays inside the requested range", () => {
    const rng = createSeededRng(99);
    const values = Array.from({ length: 500 }, () => rng.nextInt(6));
    for (const value of values) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(6);
    }
  });

  it("accepts string seeds and rejects a bad maximum", () => {
    const first = createSeededRng("kraken");
    const second = createSeededRng("kraken");
    expect(Array.from({ length: 20 }, () => first.nextInt(22))).toEqual(
      Array.from({ length: 20 }, () => second.nextInt(22)),
    );
    expect(() => first.nextInt(0)).toThrow(RangeError);
    expect(() => first.nextInt(1.5)).toThrow(RangeError);
  });
});
