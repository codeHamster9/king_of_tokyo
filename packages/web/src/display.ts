import { BASE_V1 } from "@kot/content";
import type { Face } from "@kot/protocol";

/**
 * Display-only lookups into the `base-v1` Content pack: names, labels, and art.
 * Rules-derived numbers (Shop price, dice pool, throws) arrive in the Snapshot.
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

/** The public URL for a Monster's art; the `art` key is the lookup. */
export function monsterArtUrl(monsterId: string | null): string | null {
  const art = monsterById(monsterId)?.art;
  return art === undefined ? null : `/${art}.svg`;
}
