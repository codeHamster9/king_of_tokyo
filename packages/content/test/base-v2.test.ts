import type {
  CardDefinition,
  CardEffect,
  ContentPack,
  Face,
  GameSeat,
  GameState,
  MonsterState,
  Rng,
} from "@kot/engine";
import { createGame, step, validateContentPack } from "@kot/engine";
import { describe, expect, it } from "vitest";
import { BASE_V1, BASE_V2 } from "../src/index.js";

const EXPECTED_MONSTERS = [
  { id: "alienoid", name: "Alienoid", art: "monsters/alienoid", baseLife: 10 },
  { id: "cyber-bunny", name: "Cyber Bunny", art: "monsters/cyber-bunny", baseLife: 10 },
  { id: "gigazaur", name: "Gigazaur", art: "monsters/gigazaur", baseLife: 10 },
  { id: "kraken", name: "Kraken", art: "monsters/kraken", baseLife: 10 },
  { id: "meka-dragon", name: "Meka Dragon", art: "monsters/meka-dragon", baseLife: 10 },
  { id: "the-king", name: "The King", art: "monsters/the-king", baseLife: 10 },
] as const;

/**
 * The independent literal copy of the base-game fact sheet. It is deliberately
 * not derived from the pack: editing the pack without editing this table fails.
 */
const EXPECTED_CARDS = [
  // Discard — 18 cards, 17 names.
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
    id: "card.death-from-above",
    name: "Death from Above",
    cost: 5,
    kind: "discard",
    text: "+2 Victory Points; take control of Tokyo if you are not already in it. All other monsters must Yield.",
    effects: [{ type: "gainVp", amount: 2 }, { type: "forceYield" }, { type: "takeTokyo" }],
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
    id: "card.frenzy",
    name: "Frenzy",
    cost: 7,
    kind: "discard",
    text: "Take another turn immediately after this one.",
    effects: [{ type: "special", special: "extraTurn" }],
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
    id: "card.high-altitude-bombing",
    name: "High Altitude Bombing",
    cost: 4,
    kind: "discard",
    text: "All monsters (including you) take 3 damage.",
    effects: [
      { type: "damageAllOthers", amount: 3 },
      { type: "damageSelf", amount: 3 },
    ],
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

  // Keep — 48 cards, 47 names.
  {
    id: "card.acid-attack",
    name: "Acid Attack",
    cost: 6,
    kind: "keep",
    text: "Deal 1 extra damage each turn (even when you don't otherwise attack).",
    effects: [
      {
        type: "trigger",
        on: "startOfTurn",
        effects: [{ type: "damageAttackable", amount: 1 }],
      },
    ],
  },
  {
    id: "card.alien-metabolism",
    name: "Alien Metabolism",
    cost: 3,
    kind: "keep",
    text: "Buying cards costs you 1 less Energy.",
    effects: [{ type: "costDelta", amount: -1 }],
  },
  {
    id: "card.alpha-monster",
    name: "Alpha Monster",
    cost: 5,
    kind: "keep",
    text: "Gain 1 Victory Point when you attack.",
    effects: [
      {
        type: "trigger",
        on: "attack",
        effects: [{ type: "gainVp", amount: 1 }],
      },
    ],
  },
  {
    id: "card.armor-plating",
    name: "Armor Plating",
    cost: 4,
    kind: "keep",
    text: "Do not lose Life when you lose exactly 1 Life.",
    effects: [{ type: "damageReduction", amount: 1 }],
  },
  {
    id: "card.background-dweller",
    name: "Background Dweller",
    cost: 4,
    kind: "keep",
    text: "You can always reroll any 3s you have.",
    effects: [{ type: "rerollFaces", faces: ["3"] }],
  },
  {
    id: "card.burrowing",
    name: "Burrowing",
    cost: 5,
    kind: "keep",
    text: "Deal 1 extra damage while in Tokyo. When you Yield Tokyo, deal 1 damage to the monster that wounded you.",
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
    id: "card.camouflage",
    name: "Camouflage",
    cost: 3,
    kind: "keep",
    text: "If you take damage, roll a die for each damage point. On a heart, you do not take that damage point.",
    effects: [
      {
        type: "trigger",
        on: "damaged",
        effects: [{ type: "damageRollHearts" }],
      },
    ],
  },
  {
    id: "card.complete-destruction",
    name: "Complete Destruction",
    cost: 3,
    kind: "keep",
    text: "If you roll 1, 2, 3, heart, claw and energy, gain 9 Victory Points in addition to the normal results.",
    effects: [
      {
        type: "trigger",
        on: "rollPattern",
        condition: {
          kind: "pattern",
          faces: ["1", "2", "3", "heart", "smash", "energy"],
        },
        effects: [{ type: "gainVp", amount: 9 }],
      },
    ],
  },
  {
    id: "card.dedicated-news-team",
    name: "Dedicated News Team",
    cost: 3,
    kind: "keep",
    text: "Gain 1 Victory Point whenever you buy a card.",
    effects: [
      {
        type: "trigger",
        on: "buy",
        effects: [{ type: "gainVp", amount: 1 }],
      },
    ],
  },
  {
    id: "card.eater-of-the-dead",
    name: "Eater of the Dead",
    cost: 4,
    kind: "keep",
    text: "Gain 3 Victory Points every time a monster's Life reaches 0.",
    effects: [
      {
        type: "trigger",
        on: "death",
        effects: [{ type: "gainVp", amount: 3 }],
      },
    ],
  },
  {
    id: "card.energy-hoarder",
    name: "Energy Hoarder",
    cost: 3,
    kind: "keep",
    text: "At the end of your turn, gain 1 Victory Point for every 6 Energy you have.",
    effects: [
      {
        type: "trigger",
        on: "endOfTurn",
        effects: [{ type: "gainVpPerEnergy", amount: 1, per: 6 }],
      },
    ],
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
    id: "card.fire-breathing",
    name: "Fire Breathing",
    cost: 4,
    kind: "keep",
    text: "Your left and right neighbours take 1 extra damage when you deal damage.",
    effects: [
      {
        type: "trigger",
        on: "attack",
        effects: [{ type: "damageNeighbours", amount: 1 }],
      },
    ],
  },
  {
    id: "card.freeze-time",
    name: "Freeze Time",
    cost: 5,
    kind: "keep",
    text: "On a turn where you score 1-1-1, you can take another turn with one fewer die.",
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
    id: "card.friend-of-children",
    name: "Friend of Children",
    cost: 3,
    kind: "keep",
    text: "When you gain any Energy, gain 1 extra Energy.",
    effects: [
      {
        type: "trigger",
        on: "energyGain",
        effects: [{ type: "gainEnergy", amount: 1 }],
      },
    ],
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
    id: "card.gourmet",
    name: "Gourmet",
    cost: 4,
    kind: "keep",
    text: "When scoring 1-1-1, gain 2 extra Victory Points.",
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
    id: "card.healing-ray",
    name: "Healing Ray",
    cost: 4,
    kind: "keep",
    text: "You can heal other monsters with your hearts. They must pay you 2 Energy for each damage you heal (or their remaining Energy if they don't have enough).",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        choice: { kind: "targetMonster", optional: false },
        effects: [{ type: "healOther", energyPerLife: 2 }],
      },
    ],
  },
  {
    id: "card.herbivore",
    name: "Herbivore",
    cost: 5,
    kind: "keep",
    text: "At the end of your turn, gain 1 Victory Point if you did not damage anyone.",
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
    id: "card.herd-culler",
    name: "Herd Culler",
    cost: 3,
    kind: "keep",
    text: "Once per turn, you can change one of your dice to a 1.",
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
    id: "card.it-has-a-child",
    name: "It Has a Child!",
    cost: 7,
    kind: "keep",
    text: "If you are eliminated, discard all your cards and lose all your Victory Points, heal to 10 Life, and start again. Keep your Energy.",
    effects: [{ type: "special", special: "itHasAChild" }],
  },
  {
    id: "card.jets",
    name: "Jets",
    cost: 5,
    kind: "keep",
    text: "You take no damage when you Yield Tokyo.",
    effects: [{ type: "noYieldDamage" }],
  },
  {
    id: "card.made-in-a-lab",
    name: "Made in a Lab",
    cost: 2,
    kind: "keep",
    text: "While buying cards, you may peek at the top card of the deck and buy it.",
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
    id: "card.metamorph",
    name: "Metamorph",
    cost: 3,
    kind: "keep",
    text: "At the end of your turn, you may discard any Keep cards you have to receive the Energy they were purchased for.",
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
    id: "card.mimic",
    name: "Mimic",
    cost: 8,
    kind: "keep",
    text: "Choose a card any monster has in play and put a mimic counter on it. This card counts as a duplicate of that card as if it had just been bought. Spend 1 Energy at the start of your turn to change the power you are mimicking.",
    effects: [{ type: "special", special: "mimic" }],
  },
  {
    id: "card.battery-monster",
    name: "Battery Monster",
    cost: 3,
    kind: "keep",
    text: "When you purchase this card, put as many Energy as you want on it from your reserve. Match this from the bank. At the start of each turn, take 2 Energy off and add them to your reserve. When there are no Energy left, discard this card.",
    effects: [{ type: "energyBank", perTurn: 2 }],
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
    id: "card.omnivore",
    name: "Omnivore",
    cost: 4,
    kind: "keep",
    text: "Once each turn, you can score 1-2-3 for 2 Victory Points. You can use these dice in other combinations.",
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
    id: "card.opportunist",
    name: "Opportunist",
    cost: 3,
    kind: "keep",
    text: "Whenever a new card is revealed, you have the option of purchasing it as soon as it is revealed.",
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
    id: "card.parasitic-tentacles",
    name: "Parasitic Tentacles",
    cost: 4,
    kind: "keep",
    text: "You can purchase cards from other monsters. Pay them the Energy cost.",
    effects: [{ type: "special", special: "parasiticTentacles" }],
  },
  {
    id: "card.plot-twist",
    name: "Plot Twist",
    cost: 3,
    kind: "keep",
    text: "Change one die to any result. Discard this card when used.",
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
    id: "card.poison-quills",
    name: "Poison Quills",
    cost: 3,
    kind: "keep",
    text: "When you score 2-2-2, also deal 2 damage.",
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
    id: "card.poison-spit",
    name: "Poison Spit",
    cost: 4,
    kind: "keep",
    text: "When you deal damage to monsters, give them a poison counter. Monsters take 1 damage for each poison counter they have at the end of their turn. You can remove a poison counter with a heart instead of healing.",
    effects: [
      {
        type: "trigger",
        on: "attack",
        effects: [{ type: "token", token: "poison", amount: 1, target: "attacked" }],
      },
    ],
  },
  {
    id: "card.psychic-probe",
    name: "Psychic Probe",
    cost: 3,
    kind: "keep",
    text: "You can reroll one die of each other monster after its last roll. If you roll a heart, discard this card.",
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
    id: "card.rapid-healing",
    name: "Rapid Healing",
    cost: 3,
    kind: "keep",
    text: "At any time, you can spend 2 Energy to heal 1 damage.",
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
    id: "card.regeneration",
    name: "Regeneration",
    cost: 4,
    kind: "keep",
    text: "When you heal, heal 1 extra damage.",
    effects: [{ type: "healBonus", amount: 1 }],
  },
  {
    id: "card.rooting-for-the-underdog",
    name: "Rooting for the Underdog",
    cost: 3,
    kind: "keep",
    text: "At the end of a turn when you have the fewest Victory Points, gain 1 Victory Point.",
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
    id: "card.shrink-ray",
    name: "Shrink Ray",
    cost: 6,
    kind: "keep",
    text: "When you deal damage to monsters, give them a shrink counter. A monster rolls one less die for each shrink counter. You can remove a shrink counter with a heart instead of healing.",
    effects: [
      {
        type: "trigger",
        on: "attack",
        effects: [{ type: "token", token: "shrink", amount: 1, target: "attacked" }],
      },
    ],
  },
  {
    id: "card.smoke-cloud",
    name: "Smoke Cloud",
    cost: 4,
    kind: "keep",
    text: "This card starts with 3 charges. Spend a charge for an extra reroll. Discard this card when all charges are spent.",
    effects: [{ type: "token", token: "smoke", amount: 3, target: "self" }],
  },
  {
    id: "card.solar-powered",
    name: "Solar Powered",
    cost: 2,
    kind: "keep",
    text: "At the end of your turn, gain 1 Energy if you have no Energy.",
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
    id: "card.spiked-tail",
    name: "Spiked Tail",
    cost: 5,
    kind: "keep",
    text: "When you attack, deal 1 extra damage.",
    effects: [{ type: "damageBonus", amount: 1 }],
  },
  {
    id: "card.stretchy",
    name: "Stretchy",
    cost: 3,
    kind: "keep",
    text: "You can spend 2 Energy to change one of your dice to any result.",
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
    id: "card.energy-drink",
    name: "Energy Drink",
    cost: 4,
    kind: "keep",
    text: "Spend 1 Energy to get 1 extra reroll.",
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
    id: "card.urbavore",
    name: "Urbavore",
    cost: 4,
    kind: "keep",
    text: "Gain 1 extra Victory Point when you begin your turn in Tokyo. Deal 1 extra damage when dealing damage from Tokyo.",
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
    id: "card.were-only-making-it-stronger",
    name: "We're Only Making It Stronger",
    cost: 3,
    kind: "keep",
    text: "When you lose 2 or more Life, gain 1 Energy.",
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
    id: "card.wings",
    name: "Wings",
    cost: 6,
    kind: "keep",
    text: "Spend 2 Energy to take no damage for the rest of the turn.",
    effects: [
      {
        type: "activated",
        timing: "anyTime",
        cost: { energy: 2 },
        effects: [{ type: "preventDamage", scope: "turn" }],
      },
    ],
  },
] as const;

const PACK: ContentPack = BASE_V2;
const fixedRng: Rng = { nextInt: () => 0 };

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

/** Every effect type in a card, including nested trigger/activated effects. */
function effectTypes(card: CardDefinition): Set<string> {
  const found = new Set<string>();
  const visit = (effects: readonly CardEffect[]): void => {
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

function cardsWith(type: string): number {
  return BASE_V2.cards.filter((card) => effectTypes(card).has(type)).length;
}

function brokenPack(change: (cards: readonly CardDefinition[]) => readonly unknown[]): ContentPack {
  return { ...BASE_V2, cards: change(BASE_V2.cards) } as unknown as ContentPack;
}

function seats(count: number): GameSeat[] {
  return PACK.monsters.slice(0, count).map((monster, seat) => ({ seat, monsterId: monster.id }));
}

function monster(game: GameState, seat: number): MonsterState {
  const found = game.monsters.find((candidate) => candidate.seat === seat);
  if (found === undefined) {
    throw new Error(`no Monster at seat ${seat}`);
  }
  return found;
}

/** A Game already buying, with the named cards in Shop slots, energy on seat 0. */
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

function buy(game: GameState, slot = 0): GameState {
  return step(game, { type: "buy", seat: 0, slot }, PACK, fixedRng);
}

describe("base-v2 Monsters", () => {
  it("keeps the six base Monsters", () => {
    expect(BASE_V2.monsters).toHaveLength(EXPECTED_MONSTERS.length);
    for (const expected of EXPECTED_MONSTERS) {
      expect(BASE_V2.monsters.find((candidate) => candidate.id === expected.id)).toEqual(expected);
    }
  });
});

describe("base-v2 Power cards", () => {
  it("matches the fact sheet card for card", () => {
    expect(BASE_V2.cards).toHaveLength(EXPECTED_CARDS.length);
    for (const expected of EXPECTED_CARDS) {
      expect(cardById(BASE_V2.cards, expected.id)).toEqual(expected);
    }
  });

  it("pins the complete deck counts", () => {
    expect(BASE_V2.monsters).toHaveLength(6);
    expect(BASE_V2.cards).toHaveLength(66);
    expect(new Set(BASE_V2.cards.map(nameOf)).size).toBe(64);
    expect(BASE_V2.cards.filter((card) => card.kind === "keep")).toHaveLength(48);
    expect(BASE_V2.cards.filter((card) => card.kind === "discard")).toHaveLength(18);
    expect(countByName(BASE_V2.cards, "Extra Head")).toBe(2);
    expect(countByName(BASE_V2.cards, "Evacuation Orders")).toBe(2);
    expect(countByName(BASE_V2.cards, "Death from Above")).toBe(1);
  });

  it("keeps both doubles distinguishable but otherwise identical", () => {
    for (const name of ["Extra Head", "Evacuation Orders"]) {
      const copies = BASE_V2.cards.filter((card) => card.name === name);
      expect(copies).toHaveLength(2);
      const [first, second] = copies;
      if (first === undefined || second === undefined) {
        throw new Error(`expected two copies of "${name}"`);
      }
      expect(first.id).not.toBe(second.id);
      expect({ ...first, id: "" }).toEqual({ ...second, id: "" });
    }
  });

  it("preserves every v1 card id and name", () => {
    for (const card of BASE_V1.cards) {
      const v2 = cardById(BASE_V2.cards, card.id);
      expect(v2.name).toBe(card.name);
    }
  });

  it("uses the verified 2nd-edition names for new cards", () => {
    expect(cardById(BASE_V2.cards, "card.death-from-above").name).toBe("Death from Above");
    expect(cardById(BASE_V2.cards, "card.battery-monster").name).toBe("Battery Monster");
    expect(cardById(BASE_V2.cards, "card.energy-drink").name).toBe("Energy Drink");
    for (const name of ["Drop from High Altitude", "Monster Batteries", "Telepath"]) {
      expect(BASE_V2.cards.some((card) => card.name === name)).toBe(false);
    }
  });

  it("applies the verified Armor Plating errata", () => {
    expect(cardById(BASE_V2.cards, "card.armor-plating").text).toBe(
      "Do not lose Life when you lose exactly 1 Life.",
    );
  });

  it("loads and validates as a legal complete Content pack", () => {
    expect(() => validateContentPack(BASE_V2)).not.toThrow();
  });
});

describe("base-v2 trigger and special metadata", () => {
  it("authors trigger data without resolving it", () => {
    expect(cardsWith("trigger")).toBe(24);
    expect(cardsWith("activated")).toBe(8);
    expect(cardsWith("token")).toBe(3);
    expect(cardsWith("special")).toBe(5);
    const union = BASE_V2.cards.filter((card) => {
      const types = effectTypes(card);
      return ["trigger", "activated", "token", "special"].some((type) => types.has(type));
    });
    expect(union).toHaveLength(37);
  });

  it("leaves v2.1 cards inert when bought", () => {
    const mimic = buy(shopping(["card.mimic"]));
    expect(monster(mimic, 0).keeps).toEqual(["card.mimic"]);
    expect(monster(mimic, 0).energy).toBe(22);
    expect(mimic.phase).toBe("buying");
    expect(mimic.discard).toEqual([]);

    const acid = buy(shopping(["card.acid-attack"]));
    expect(monster(acid, 0).keeps).toEqual(["card.acid-attack"]);
    expect(monster(acid, 1).life).toBe(10);

    const frenzy = buy(shopping(["card.frenzy"]));
    expect(frenzy.discard).toContain("card.frenzy");
    expect(frenzy.turn.seat).toBe(0);
    expect(frenzy.phase).toBe("buying");

    const smoke = buy(shopping(["card.smoke-cloud"]));
    expect(monster(smoke, 0).keeps).toEqual(["card.smoke-cloud"]);
    expect(smoke.prompt).toBeNull();
    expect(smoke.decisions).toEqual([]);
  });

  it("still resolves a v2.0 Discard card", () => {
    const after = buy(shopping(["card.high-altitude-bombing"]));
    expect(monster(after, 0).life).toBe(7);
    expect(monster(after, 1).life).toBe(7);
    expect(monster(after, 2).life).toBe(7);
    expect(after.discard).toContain("card.high-altitude-bombing");
  });
});

describe("base-v2 validation failures", () => {
  it("rejects a card with no implementation", () => {
    const broken = brokenPack((cards) =>
      cards.map((card, index) => (index === 0 ? { ...card, effects: [] } : card)),
    );
    expect(() => validateContentPack(broken)).toThrow(
      /Card "card.apartment-building" has no implementation: its effects list is empty/,
    );
  });

  it("rejects an unknown effect primitive with a clear message", () => {
    const broken = brokenPack((cards) =>
      cards.map((card, index) =>
        index === 0 ? { ...card, effects: [{ type: "explode", amount: 1 }] } : card,
      ),
    );
    expect(() => validateContentPack(broken)).toThrow(
      /Card "card.apartment-building" uses unknown effect primitive "explode"/,
    );
  });

  it("rejects an unknown trigger event", () => {
    const broken = brokenPack((cards) =>
      cards.map((card, index) =>
        index === 0
          ? {
              ...card,
              effects: [
                { type: "trigger", on: "explode", effects: [{ type: "gainVp", amount: 1 }] },
              ],
            }
          : card,
      ),
    );
    expect(() => validateContentPack(broken)).toThrow(
      /Card "card.apartment-building" uses unknown trigger event "explode"/,
    );
  });

  it("rejects unknown condition, choice, token, and special kinds", () => {
    expect(() =>
      validateContentPack(
        brokenPack((cards) =>
          cards.map((card, index) =>
            index === 0
              ? {
                  ...card,
                  effects: [
                    {
                      type: "trigger",
                      on: "attack",
                      condition: { kind: "moonPhase" },
                      effects: [{ type: "gainVp", amount: 1 }],
                    },
                  ],
                }
              : card,
          ),
        ),
      ),
    ).toThrow(/uses an unknown trigger condition/);

    expect(() =>
      validateContentPack(
        brokenPack((cards) =>
          cards.map((card, index) =>
            index === 0
              ? {
                  ...card,
                  effects: [
                    {
                      type: "trigger",
                      on: "attack",
                      choice: { kind: "pickFlower", optional: true },
                      effects: [{ type: "gainVp", amount: 1 }],
                    },
                  ],
                }
              : card,
          ),
        ),
      ),
    ).toThrow(/uses unknown choice kind "pickFlower"/);

    expect(() =>
      validateContentPack(
        brokenPack((cards) =>
          cards.map((card, index) =>
            index === 0
              ? {
                  ...card,
                  effects: [{ type: "token", token: "slime", amount: 1, target: "self" }],
                }
              : card,
          ),
        ),
      ),
    ).toThrow(/uses unknown token kind "slime"/);

    expect(() =>
      validateContentPack(
        brokenPack((cards) =>
          cards.map((card, index) =>
            index === 0 ? { ...card, effects: [{ type: "special", special: "teleport" }] } : card,
          ),
        ),
      ),
    ).toThrow(/uses unknown special kind "teleport"/);
  });

  it("rejects illegal amounts and empty ordered effects", () => {
    expect(() =>
      validateContentPack(
        brokenPack((cards) =>
          cards.map((card, index) =>
            index === 0 ? { ...card, effects: [{ type: "gainVp", amount: -1 }] } : card,
          ),
        ),
      ),
    ).toThrow(/needs a non-negative amount/);

    expect(() =>
      validateContentPack(
        brokenPack((cards) =>
          cards.map((card, index) =>
            index === 0
              ? { ...card, effects: [{ type: "trigger", on: "attack", effects: [] }] }
              : card,
          ),
        ),
      ),
    ).toThrow(/trigger needs at least one effect/);

    expect(() =>
      validateContentPack(
        brokenPack((cards) =>
          cards.map((card, index) =>
            index === 0
              ? {
                  ...card,
                  effects: [{ type: "special", special: "extraTurn", dicePenalty: -1 }],
                }
              : card,
          ),
        ),
      ),
    ).toThrow(/needs a non-negative amount/);
  });

  it("rejects a pack whose declared counts no longer hold", () => {
    expect(() => validateContentPack(brokenPack((cards) => cards.slice(0, -1)))).toThrow(
      /ContentPack "base-v2" has 65 cards, expected 66/,
    );
  });

  it("rejects a missing double or a third copy", () => {
    const broken = brokenPack((cards) =>
      cards.map((card) =>
        card.id === "card.evacuation-orders-2"
          ? { ...card, id: "card.extra-head-3", name: "Extra Head" }
          : card,
      ),
    );
    expect(() => validateContentPack(broken)).toThrow(
      /ContentPack "base-v2" must print "Evacuation Orders" twice, found 1 copy/,
    );
  });

  it("rejects a changed Keep/Discard split", () => {
    const broken = brokenPack((cards) =>
      cards.map((card) =>
        card.id === "card.acid-attack" ? { ...card, kind: "discard" as const } : card,
      ),
    );
    expect(() => validateContentPack(broken)).toThrow(
      /ContentPack "base-v2" has 47 Keep cards, expected 48/,
    );
  });

  it("rejects a duplicate card id", () => {
    const first = BASE_V2.cards[0];
    if (first === undefined) {
      throw new Error("base-v2 needs cards");
    }
    expect(() =>
      validateContentPack({ ...BASE_V2, cards: [...BASE_V2.cards, first] } as ContentPack),
    ).toThrow(/duplicate Card id "card.apartment-building"/);
  });

  it("never parses display text: gibberish still loads and deals", () => {
    const relabelled: ContentPack = {
      ...BASE_V2,
      cards: BASE_V2.cards.map((card) => ({
        ...card,
        text: "%% 99 smash hearts; the engine must not read this %%",
      })),
    };
    expect(() => validateContentPack(relabelled)).not.toThrow();

    const game = createGame(seats(2), relabelled, fixedRng);
    expect(game.contentPack).toBe("base-v2");
    expect(game.shop).toHaveLength(3);
    expect(game.deck.length + game.shop.filter((card) => card !== null).length).toBe(66);
  });

  it("names every die face the pattern conditions use", () => {
    const faces = new Set<Face>(["1", "2", "3", "heart", "energy", "smash"]);
    const pattern = cardById(BASE_V2.cards, "card.complete-destruction").effects[0];
    if (pattern?.type !== "trigger" || pattern.condition?.kind !== "pattern") {
      throw new Error("Complete Destruction needs a pattern condition");
    }
    for (const face of pattern.condition.faces) {
      expect(faces.has(face)).toBe(true);
    }
  });
});
