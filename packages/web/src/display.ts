import { BASE_V2 } from "@kot/content";
import type { Face } from "@kot/protocol";

/**
 * Display-only lookups into the `base-v2` Content pack: names, labels, and art.
 * Rules-derived numbers (Shop price, dice pool, throws) arrive in the Snapshot.
 */
const monsters = new Map(BASE_V2.monsters.map((monster) => [monster.id, monster]));
const cards = new Map(BASE_V2.cards.map((card) => [card.id, card]));

export type CardDefinition = (typeof BASE_V2.cards)[number];
export type MonsterDefinition = (typeof BASE_V2.monsters)[number];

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

/**
 * Whether a `targetDie` choice also needs the new face. Only cards whose die
 * change is "any result" (Plot Twist) do; Herd Culler's printed 1 is fixed.
 * This reads the static card text for display, not a rule.
 */
export function choiceNeedsFace(cardId: string, triggerIndex: number): boolean {
  const effect = cardById(cardId)?.effects[triggerIndex];
  if (effect === undefined) {
    return false;
  }
  if (effect.type !== "activated" && effect.type !== "trigger") {
    return false;
  }
  return effect.effects.some((nested) => nested.type === "changeDie" && nested.anyResult === true);
}
