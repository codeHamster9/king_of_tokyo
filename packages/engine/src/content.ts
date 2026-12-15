import type { CardDefinition, CardEffect, ContentPack } from "./types.js";

const EFFECT_TYPES: ReadonlySet<string> = new Set<CardEffect["type"]>([
  "gainVp",
  "heal",
  "damageSelf",
  "damageAllOthers",
  "othersLoseVp",
  "othersLoseHalfEnergy",
  "gainEnergy",
  "maxLife",
  "diceCount",
  "rerolls",
  "costDelta",
  "damageReduction",
  "attacksHitAll",
]);

/**
 * Validates a Content pack before a Game uses it. The engine never parses card
 * text; it only accepts the primitives it knows (ADR-0016). Ticket 03's pack
 * test pins the v1 counts on top of this structural check.
 */
export function validateContentPack(pack: ContentPack): void {
  if (typeof pack.id !== "string" || pack.id.length === 0) {
    throw new Error("ContentPack.id must be a non-empty string");
  }
  if (!Array.isArray(pack.monsters) || pack.monsters.length === 0) {
    throw new Error("ContentPack.monsters must contain at least one Monster");
  }
  if (!Array.isArray(pack.cards)) {
    throw new Error("ContentPack.cards must be an array");
  }

  const monsterIds = new Set<string>();
  for (const monster of pack.monsters) {
    if (typeof monster.id !== "string" || monster.id.length === 0) {
      throw new Error("Monster id must be a non-empty string");
    }
    if (monsterIds.has(monster.id)) {
      throw new Error(`duplicate Monster id "${monster.id}"`);
    }
    monsterIds.add(monster.id);
    if (!Number.isInteger(monster.baseLife) || monster.baseLife <= 0) {
      throw new Error(`Monster "${monster.id}" must have a positive integer baseLife`);
    }
  }

  const cardIds = new Set<string>();
  for (const card of pack.cards) {
    validateCard(card, cardIds);
  }
}

function validateCard(card: CardDefinition, seen: Set<string>): void {
  if (typeof card.id !== "string" || card.id.length === 0) {
    throw new Error("Card id must be a non-empty string");
  }
  if (seen.has(card.id)) {
    throw new Error(`duplicate Card id "${card.id}"`);
  }
  seen.add(card.id);
  if (!Number.isInteger(card.cost) || card.cost < 0) {
    throw new Error(`Card "${card.id}" must have a non-negative integer cost`);
  }
  if (card.kind !== "keep" && card.kind !== "discard") {
    throw new Error(`Card "${card.id}" must be "keep" or "discard"`);
  }
  if (!Array.isArray(card.effects)) {
    throw new Error(`Card "${card.id}" must have an effects array`);
  }
  for (const effect of card.effects) {
    validateEffect(card.id, effect);
  }
}

function validateEffect(cardId: string, effect: CardEffect): void {
  if (typeof effect !== "object" || effect === null || typeof effect.type !== "string") {
    throw new Error(`Card "${cardId}" has a malformed effect`);
  }
  if (!EFFECT_TYPES.has(effect.type)) {
    throw new Error(`Card "${cardId}" uses unknown effect primitive "${effect.type}"`);
  }
  switch (effect.type) {
    case "gainVp":
    case "heal":
    case "damageSelf":
    case "damageAllOthers":
    case "othersLoseVp":
    case "gainEnergy":
    case "maxLife":
    case "diceCount":
    case "rerolls":
    case "damageReduction":
      if (!Number.isInteger(effect.amount) || effect.amount < 0) {
        throw new Error(`Card "${cardId}" effect "${effect.type}" needs a non-negative amount`);
      }
      return;
    case "costDelta":
      if (!Number.isInteger(effect.amount)) {
        throw new Error(`Card "${cardId}" effect "costDelta" needs an integer amount`);
      }
      return;
    case "othersLoseHalfEnergy":
    case "attacksHitAll":
      return;
    default: {
      const unreachable: never = effect;
      throw new Error(`Card "${cardId}" has an unhandled effect ${JSON.stringify(unreachable)}`);
    }
  }
}
