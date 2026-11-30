import { BASE_V1 } from "@kot/content";
import type { Face } from "@kot/protocol";

/**
 * Display-only lookups into the `base-v1` Content pack. The engine owns the
 * rules; these helpers turn card effects into the two numbers the screen must
 * show: the effective Shop price and how many throws this Monster gets.
 */
const monsters = new Map(BASE_V1.monsters.map((monster) => [monster.id, monster]));
const cards = new Map(BASE_V1.cards.map((card) => [card.id, card]));

export type CardDefinition = (typeof BASE_V1.cards)[number];
export type MonsterDefinition = (typeof BASE_V1.monsters)[number];

export function monsterById(id: string | null): MonsterDefinition | undefined {
  return id === null ? undefined : monsters.get(id);
}

export function monsterName(id: string | null): string {
  return monsterById(id)?.name ?? "Unknown Monster";
}

export function cardById(id: string | null): CardDefinition | undefined {
  return id === null ? undefined : cards.get(id);
}

export function cardName(id: string): string {
  return cardById(id)?.name ?? id;
}

export function faceLabel(face: Face): string {
  switch (face) {
    case "heart":
      return "Heart";
    case "energy":
      return "Energy";
    case "smash":
      return "Smash";
    default:
      return face;
  }
}

export function shopTypeLabel(card: CardDefinition): "Keep" | "Discard" {
  return card.kind === "keep" ? "Keep" : "Discard";
}

/** Alien Metabolism reduces every purchase by 1, floored at 0 (protocol.md). */
export function effectiveCost(card: CardDefinition, keeps: readonly string[]): number {
  const reduction = keeps.includes("card.alien-metabolism") ? 1 : 0;
  return Math.max(0, card.cost - reduction);
}

/**
 * Three throws, plus Giant Brain. The effect text lives in the Content pack;
 * the client only reads it to label and disable the Reroll button. The server
 * remains the authority on whether a roll is legal.
 */
export function throwsFor(keeps: readonly string[]): number {
  let throws = 3;
  for (const id of keeps) {
    for (const effect of cardById(id)?.effects ?? []) {
      if (effect.type === "rerolls") {
        throws += effect.amount;
      }
    }
  }
  return throws;
}

/** The size of this Monster's dice pool: six, plus Extra Head, capped at eight. */
export function diceFor(keeps: readonly string[]): number {
  let dice = 6;
  for (const id of keeps) {
    for (const effect of cardById(id)?.effects ?? []) {
      if (effect.type === "diceCount") {
        dice += effect.amount;
      }
    }
  }
  return Math.min(8, dice);
}
