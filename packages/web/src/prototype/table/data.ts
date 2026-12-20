import { BASE_V2 } from "@kot/content";

/**
 * THROWAWAY PROTOTYPE DATA — no backend, no Snapshot, no mutations.
 * Names and rules text come from the real `base-v2` pack so the art direction
 * is evaluated against real content.
 */

export type DiceFace = "1" | "2" | "3" | "heart" | "energy" | "smash";
export type Place = "outside" | "city" | "bay";

export interface PrototypeMonster {
  readonly id: string;
  readonly name: string;
  readonly life: number;
  readonly maxLife: number;
  readonly victoryPoints: number;
  readonly energy: number;
  readonly place: Place;
  readonly you: boolean;
  readonly acting: boolean;
}

export interface PrototypeCard {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly cost: number;
  readonly kind: "keep" | "discard";
}

export interface PrototypeShopSlot {
  readonly card: PrototypeCard;
  readonly cost: number;
  readonly affordable: boolean;
}

interface PrototypeGameBase {
  readonly roomCode: string;
  readonly turn: number;
  readonly phase: string;
  readonly ticker: string;
  readonly deckCount: number;
  readonly discardCount: number;
  readonly dice: readonly DiceFace[];
  readonly activeCard: PrototypeCard;
  readonly activationCost: number;
  readonly shop: readonly [PrototypeShopSlot, PrototypeShopSlot, PrototypeShopSlot];
}

export interface PrototypeGame extends PrototypeGameBase {
  readonly monsters: readonly [PrototypeMonster, PrototypeMonster];
}

/** Six Seats: 2–6 players, Tokyo City occupied and Tokyo Bay open. */
export interface PrototypeGameSix extends PrototypeGameBase {
  readonly monsters: readonly [
    PrototypeMonster,
    PrototypeMonster,
    PrototypeMonster,
    PrototypeMonster,
    PrototypeMonster,
    PrototypeMonster,
  ];
}

function findCard(id: string): PrototypeCard {
  const card = BASE_V2.cards.find((candidate) => candidate.id === id);
  if (card === undefined) {
    throw new Error(`prototype: missing card ${id}`);
  }
  return {
    id: card.id,
    name: card.name ?? card.id,
    text: card.text ?? "",
    cost: card.cost,
    kind: card.kind,
  };
}

function findMonster(id: string): { id: string; name: string; baseLife: number } {
  const monster = BASE_V2.monsters.find((candidate) => candidate.id === id);
  if (monster === undefined) {
    throw new Error(`prototype: missing monster ${id}`);
  }
  return { id: monster.id, name: monster.name, baseLife: monster.baseLife };
}

function monsterOf(
  id: string,
  stats: {
    readonly life: number;
    readonly victoryPoints: number;
    readonly energy: number;
    readonly place: Place;
    readonly you: boolean;
    readonly acting: boolean;
  },
): PrototypeMonster {
  const def = findMonster(id);
  return { id: def.id, name: def.name, maxLife: def.baseLife, ...stats };
}

const youEnergy = 5;

function shopSlot(id: string): PrototypeShopSlot {
  const card = findCard(id);
  return { card, cost: card.cost, affordable: card.cost <= youEnergy };
}

function makeBase(overrides: {
  readonly roomCode: string;
  readonly turn: number;
  readonly deckCount: number;
  readonly discardCount: number;
}): PrototypeGameBase {
  return {
    roomCode: overrides.roomCode,
    turn: overrides.turn,
    phase: "Buying",
    ticker: "Alienoid bought Stretchy",
    deckCount: overrides.deckCount,
    discardCount: overrides.discardCount,
    // All six faces in one settled throw, purely to show every die face.
    dice: ["1", "2", "3", "heart", "energy", "smash"],
    activeCard: findCard("card.stretchy"),
    activationCost: 2,
    shop: [shopSlot("card.fire-blast"), shopSlot("card.armor-plating"), shopSlot("card.energize")],
  };
}

export const prototypeGame: PrototypeGame = {
  ...makeBase({ roomCode: "KOT42", turn: 3, deckCount: 28, discardCount: 3 }),
  monsters: [
    monsterOf("alienoid", {
      life: 8,
      victoryPoints: 9,
      energy: youEnergy,
      place: "outside",
      you: true,
      acting: true,
    }),
    monsterOf("cyber-bunny", {
      life: 6,
      victoryPoints: 7,
      energy: 3,
      place: "city",
      you: false,
      acting: false,
    }),
  ],
};

export const prototypeGameSix: PrototypeGameSix = {
  ...makeBase({ roomCode: "KOT66", turn: 5, deckCount: 24, discardCount: 6 }),
  monsters: [
    monsterOf("alienoid", {
      life: 8,
      victoryPoints: 9,
      energy: youEnergy,
      place: "outside",
      you: true,
      acting: true,
    }),
    monsterOf("cyber-bunny", {
      life: 7,
      victoryPoints: 8,
      energy: 2,
      place: "city",
      you: false,
      acting: false,
    }),
    monsterOf("gigazaur", {
      life: 5,
      victoryPoints: 11,
      energy: 4,
      place: "bay",
      you: false,
      acting: false,
    }),
    monsterOf("kraken", {
      life: 9,
      victoryPoints: 6,
      energy: 3,
      place: "outside",
      you: false,
      acting: false,
    }),
    monsterOf("meka-dragon", {
      life: 6,
      victoryPoints: 10,
      energy: 1,
      place: "outside",
      you: false,
      acting: false,
    }),
    monsterOf("the-king", {
      life: 4,
      victoryPoints: 12,
      energy: 6,
      place: "outside",
      you: false,
      acting: false,
    }),
  ],
};
