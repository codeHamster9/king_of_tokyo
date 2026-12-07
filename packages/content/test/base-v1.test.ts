import type { CardDefinition, ContentPack, GameSeat, MonsterDefinition } from "@kot/engine";
import { createGame, validateContentPack } from "@kot/engine";
import { describe, expect, it } from "vitest";
import { BASE_V1 } from "../src/index.js";

const EXPECTED_MONSTERS = [
  { id: "alienoid", name: "Alienoid", art: "monsters/alienoid", baseLife: 10 },
  { id: "cyber-bunny", name: "Cyber Bunny", art: "monsters/cyber-bunny", baseLife: 10 },
  { id: "gigazaur", name: "Gigazaur", art: "monsters/gigazaur", baseLife: 10 },
  { id: "kraken", name: "Kraken", art: "monsters/kraken", baseLife: 10 },
  { id: "meka-dragon", name: "Meka Dragon", art: "monsters/meka-dragon", baseLife: 10 },
  { id: "the-king", name: "The King", art: "monsters/the-king", baseLife: 10 },
] as const;

/**
 * The printed v1 table from docs/v1-cards.md. This is the independent source of
 * truth: editing the pack without editing the docs fails here.
 */
const EXPECTED_CARDS = [
  {
    id: "card.alien-metabolism",
    name: "Alien Metabolism",
    cost: 3,
    kind: "keep",
    text: "Buying cards costs you 1 less Energy.",
    effects: [{ type: "costDelta", amount: -1 }],
  },
  {
    id: "card.armor-plating",
    name: "Armor Plating",
    cost: 4,
    kind: "keep",
    text: "Ignore 1 damage.",
    effects: [{ type: "damageReduction", amount: 1 }],
  },
  {
    id: "card.even-bigger",
    name: "Even Bigger",
    cost: 4,
    kind: "keep",
    text: "Maximum Life +2; gain 2 Life when bought.",
    effects: [
      { type: "maxLife", amount: 2 },
      { type: "heal", amount: 2 },
    ],
  },
  {
    id: "card.extra-head-1",
    name: "Extra Head",
    cost: 7,
    kind: "keep",
    text: "You get 1 extra die.",
    effects: [{ type: "diceCount", amount: 1 }],
  },
  {
    id: "card.extra-head-2",
    name: "Extra Head",
    cost: 7,
    kind: "keep",
    text: "You get 1 extra die.",
    effects: [{ type: "diceCount", amount: 1 }],
  },
  {
    id: "card.giant-brain",
    name: "Giant Brain",
    cost: 5,
    kind: "keep",
    text: "One extra reroll each turn.",
    effects: [{ type: "rerolls", amount: 1 }],
  },
  {
    id: "card.nova-breath",
    name: "Nova Breath",
    cost: 7,
    kind: "keep",
    text: "Your attacks damage all other monsters.",
    effects: [{ type: "attacksHitAll" }],
  },
  {
    id: "card.apartment-building",
    name: "Apartment Building",
    cost: 5,
    kind: "discard",
    text: "+3 Victory Points.",
    effects: [{ type: "gainVp", amount: 3 }],
  },
  {
    id: "card.commuter-train",
    name: "Commuter Train",
    cost: 4,
    kind: "discard",
    text: "+2 Victory Points.",
    effects: [{ type: "gainVp", amount: 2 }],
  },
  {
    id: "card.corner-store",
    name: "Corner Store",
    cost: 3,
    kind: "discard",
    text: "+1 Victory Point.",
    effects: [{ type: "gainVp", amount: 1 }],
  },
  {
    id: "card.energize",
    name: "Energize",
    cost: 8,
    kind: "discard",
    text: "+9 Energy.",
    effects: [{ type: "gainEnergy", amount: 9 }],
  },
  {
    id: "card.evacuation-orders-1",
    name: "Evacuation Orders",
    cost: 7,
    kind: "discard",
    text: "All other monsters lose 5 Victory Points.",
    effects: [{ type: "othersLoseVp", amount: 5 }],
  },
  {
    id: "card.evacuation-orders-2",
    name: "Evacuation Orders",
    cost: 7,
    kind: "discard",
    text: "All other monsters lose 5 Victory Points.",
    effects: [{ type: "othersLoseVp", amount: 5 }],
  },
  {
    id: "card.fire-blast",
    name: "Fire Blast",
    cost: 3,
    kind: "discard",
    text: "Deal 2 damage to all other monsters.",
    effects: [{ type: "damageAllOthers", amount: 2 }],
  },
  {
    id: "card.gas-refinery",
    name: "Gas Refinery",
    cost: 6,
    kind: "discard",
    text: "+2 Victory Points; deal 3 damage to all other monsters.",
    effects: [
      { type: "gainVp", amount: 2 },
      { type: "damageAllOthers", amount: 3 },
    ],
  },
  {
    id: "card.heal",
    name: "Heal",
    cost: 3,
    kind: "discard",
    text: "Heal 2 damage.",
    effects: [{ type: "heal", amount: 2 }],
  },
  {
    id: "card.jet-fighters",
    name: "Jet Fighters",
    cost: 5,
    kind: "discard",
    text: "+5 Victory Points; take 4 damage.",
    effects: [
      { type: "gainVp", amount: 5 },
      { type: "damageSelf", amount: 4 },
    ],
  },
  {
    id: "card.national-guard",
    name: "National Guard",
    cost: 3,
    kind: "discard",
    text: "+2 Victory Points; take 2 damage.",
    effects: [
      { type: "gainVp", amount: 2 },
      { type: "damageSelf", amount: 2 },
    ],
  },
  {
    id: "card.nuclear-power-plant",
    name: "Nuclear Power Plant",
    cost: 6,
    kind: "discard",
    text: "+2 Victory Points; heal 3 damage.",
    effects: [
      { type: "gainVp", amount: 2 },
      { type: "heal", amount: 3 },
    ],
  },
  {
    id: "card.skyscraper",
    name: "Skyscraper",
    cost: 6,
    kind: "discard",
    text: "+4 Victory Points.",
    effects: [{ type: "gainVp", amount: 4 }],
  },
  {
    id: "card.tanks",
    name: "Tanks",
    cost: 4,
    kind: "discard",
    text: "+4 Victory Points; take 3 damage.",
    effects: [
      { type: "gainVp", amount: 4 },
      { type: "damageSelf", amount: 3 },
    ],
  },
  {
    id: "card.vast-storm",
    name: "Vast Storm",
    cost: 6,
    kind: "discard",
    text: "+2 Victory Points; each other monster loses 1 Energy per 2 Energy it has, rounded down.",
    effects: [{ type: "gainVp", amount: 2 }, { type: "othersLoseHalfEnergy" }],
  },
] as const;

function cardById(cards: readonly CardDefinition[], id: string): CardDefinition {
  const card = cards.find((candidate) => candidate.id === id);
  if (card === undefined) {
    throw new Error(`missing card "${id}"`);
  }
  return card;
}

function nameOf(card: CardDefinition): string {
  if (card.name === undefined) {
    throw new Error(`card "${card.id}" has no display name`);
  }
  return card.name;
}

function countByName(cards: readonly CardDefinition[], name: string): number {
  return cards.filter((card) => card.name === name).length;
}

function seats(...monsterIds: string[]): GameSeat[] {
  return monsterIds.map((monsterId, seat) => ({ seat, monsterId }));
}

describe("base-v1 Monsters", () => {
  it("loads as the base-v1 pack with the six v1 Monsters", () => {
    expect(BASE_V1.id).toBe("base-v1");
    expect(BASE_V1.monsters).toHaveLength(EXPECTED_MONSTERS.length);
    for (const expected of EXPECTED_MONSTERS) {
      const monster = BASE_V1.monsters.find((candidate) => candidate.id === expected.id);
      expect(monster).toEqual(expected);
    }
  });

  it("uses unique Monster ids and names with base Life 10", () => {
    const ids = BASE_V1.monsters.map((monster) => monster.id);
    const names = BASE_V1.monsters.map((monster: MonsterDefinition) => monster.name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
    for (const monster of BASE_V1.monsters) {
      expect(monster.baseLife).toBe(10);
    }
  });
});

describe("base-v1 Power cards", () => {
  it("matches the printed v1 table card for card", () => {
    expect(BASE_V1.cards).toHaveLength(EXPECTED_CARDS.length);
    for (const expected of EXPECTED_CARDS) {
      expect(cardById(BASE_V1.cards, expected.id)).toEqual(expected);
    }
  });

  it("pins the v1 deck counts", () => {
    expect(BASE_V1.monsters).toHaveLength(6);
    expect(BASE_V1.cards).toHaveLength(22);
    expect(new Set(BASE_V1.cards.map(nameOf)).size).toBe(20);
    expect(BASE_V1.cards.filter((card) => card.kind === "keep")).toHaveLength(7);
    expect(BASE_V1.cards.filter((card) => card.kind === "discard")).toHaveLength(15);
    expect(countByName(BASE_V1.cards, "Extra Head")).toBe(2);
    expect(countByName(BASE_V1.cards, "Evacuation Orders")).toBe(2);
  });

  it("gives the doubled names distinct ids but identical content", () => {
    for (const name of ["Extra Head", "Evacuation Orders"]) {
      const copies = BASE_V1.cards.filter((card) => card.name === name);
      expect(copies).toHaveLength(2);
      const [first, second] = copies;
      if (first === undefined || second === undefined) {
        throw new Error(`expected two copies of "${name}"`);
      }
      expect(first.id).not.toBe(second.id);
      expect({ ...first, id: "" }).toEqual({ ...second, id: "" });
    }
  });

  it("loads and validates as a legal Content pack", () => {
    expect(() => validateContentPack(BASE_V1)).not.toThrow();
  });

  it("rejects an unknown effect primitive with a clear message", () => {
    const broken = {
      ...BASE_V1,
      cards: BASE_V1.cards.map((card, index) =>
        index === 0 ? { ...card, effects: [{ type: "explode", amount: 1 }] } : card,
      ),
    } as unknown as ContentPack;
    expect(() => validateContentPack(broken)).toThrow(
      /Card "card.alien-metabolism" uses unknown effect primitive "explode"/,
    );
  });

  it("rejects a duplicate Card id", () => {
    const first = BASE_V1.cards[0];
    if (first === undefined) {
      throw new Error("base-v1 needs cards");
    }
    const broken: ContentPack = { ...BASE_V1, cards: [...BASE_V1.cards, first] };
    expect(() => validateContentPack(broken)).toThrow(/duplicate Card id "card.alien-metabolism"/);
  });

  it("never parses display text: gibberish still loads and deals", () => {
    const relabelled: ContentPack = {
      ...BASE_V1,
      cards: BASE_V1.cards.map((card) => ({
        ...card,
        name: "Not A Rule",
        text: "%% 99 smash hearts; the engine must not read this %%",
      })),
    };
    expect(() => validateContentPack(relabelled)).not.toThrow();

    const game = createGame(seats("alienoid", "kraken"), relabelled, { nextInt: () => 0 });
    expect(game.contentPack).toBe("base-v1");
    expect(game.shop).toHaveLength(3);
    expect(game.deck.length + game.shop.filter((card) => card !== null).length).toBe(22);
  });
});
