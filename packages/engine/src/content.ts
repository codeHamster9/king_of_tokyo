import type {
  CardDefinition,
  CardEffect,
  ChoiceKind,
  ContentPack,
  ContentPackCounts,
  EnergyCost,
  Face,
  SpecialKind,
  TokenKind,
  TriggerCondition,
  TriggerEvent,
} from "./types.js";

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
  "trigger",
  "activated",
  "token",
  "special",
  "damageBonus",
  "healBonus",
  "noYieldDamage",
  "damageAttackable",
  "damageNeighbours",
  "damageAttacker",
  "damageRollHearts",
  "preventDamage",
  "changeDie",
  "rerollFaces",
  "rerollOtherDie",
  "peekDeck",
  "refundKeep",
  "takeTokyo",
  "forceYield",
  "energyBank",
  "healOther",
  "gainVpPerEnergy",
  "buyRevealed",
]);

const TRIGGER_EVENTS: ReadonlySet<string> = new Set<TriggerEvent>([
  "attack",
  "damaged",
  "buy",
  "energyGain",
  "death",
  "endOfTurn",
  "startOfTurn",
  "rollPattern",
  "otherRoll",
  "yield",
  "reveal",
]);

const CONDITION_KINDS: ReadonlySet<string> = new Set<TriggerCondition["kind"]>([
  "pattern",
  "lifeLostAtLeast",
  "fewestVp",
  "noDamageDealt",
  "energyAtMost",
  "inTokyo",
]);

const CHOICE_KINDS: ReadonlySet<string> = new Set<ChoiceKind>([
  "targetMonster",
  "targetKeep",
  "targetDie",
  "payEnergy",
  "peekDeck",
  "buyRevealed",
  "discardKeep",
  "confirm",
]);

const TOKEN_KINDS: ReadonlySet<string> = new Set<TokenKind>(["poison", "shrink", "smoke", "mimic"]);

const SPECIAL_KINDS: ReadonlySet<string> = new Set<SpecialKind>([
  "mimic",
  "parasiticTentacles",
  "itHasAChild",
  "extraTurn",
]);

const FACES: ReadonlySet<string> = new Set<Face>(["1", "2", "3", "heart", "energy", "smash"]);

/**
 * Validates a Content pack before a Game uses it. The engine never parses card
 * text; it only accepts the primitives it knows (ADR-0016, ADR-0024). When a
 * pack declares `counts`, the complete-deck shape is enforced too.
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

  if (pack.counts !== undefined) {
    validateCounts(pack, pack.counts);
  }
}

function validateCounts(pack: ContentPack, counts: ContentPackCounts): void {
  if (counts.monsters !== undefined && pack.monsters.length !== counts.monsters) {
    throw new Error(
      `ContentPack "${pack.id}" has ${pack.monsters.length} Monsters, expected ${counts.monsters}`,
    );
  }
  if (counts.cards !== undefined && pack.cards.length !== counts.cards) {
    throw new Error(
      `ContentPack "${pack.id}" has ${pack.cards.length} cards, expected ${counts.cards}`,
    );
  }
  if (counts.keep !== undefined) {
    const keep = pack.cards.filter((card) => card.kind === "keep").length;
    if (keep !== counts.keep) {
      throw new Error(`ContentPack "${pack.id}" has ${keep} Keep cards, expected ${counts.keep}`);
    }
  }
  if (counts.discard !== undefined) {
    const discard = pack.cards.filter((card) => card.kind === "discard").length;
    if (discard !== counts.discard) {
      throw new Error(
        `ContentPack "${pack.id}" has ${discard} Discard cards, expected ${counts.discard}`,
      );
    }
  }

  const doubles = counts.doubles ?? [];
  if (counts.names !== undefined || doubles.length > 0) {
    const nameCounts = new Map<string, number>();
    for (const card of pack.cards) {
      if (typeof card.name !== "string" || card.name.length === 0) {
        throw new Error(`ContentPack "${pack.id}" needs a display name on every Card`);
      }
      nameCounts.set(card.name, (nameCounts.get(card.name) ?? 0) + 1);
    }
    if (counts.names !== undefined && nameCounts.size !== counts.names) {
      throw new Error(
        `ContentPack "${pack.id}" has ${nameCounts.size} card names, expected ${counts.names}`,
      );
    }
    for (const name of doubles) {
      const copies = nameCounts.get(name) ?? 0;
      if (copies !== 2) {
        throw new Error(
          `ContentPack "${pack.id}" must print "${name}" twice, found ${copies} cop${copies === 1 ? "y" : "ies"}`,
        );
      }
    }
    for (const [name, copies] of nameCounts) {
      if (copies > 1 && !doubles.includes(name)) {
        throw new Error(
          `ContentPack "${pack.id}" prints "${name}" ${copies} times but does not declare it doubled`,
        );
      }
    }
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
  if (card.effects.length === 0) {
    throw new Error(`Card "${card.id}" has no implementation: its effects list is empty`);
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
      requireNonNegativeAmount(cardId, effect.type, effect.amount);
      return;
    case "costDelta":
      if (!Number.isInteger(effect.amount)) {
        throw new Error(`Card "${cardId}" effect "costDelta" needs an integer amount`);
      }
      return;
    case "othersLoseHalfEnergy":
    case "attacksHitAll":
    case "noYieldDamage":
    case "damageRollHearts":
    case "refundKeep":
    case "takeTokyo":
    case "forceYield":
    case "buyRevealed":
      return;
    case "trigger":
      validateTrigger(cardId, effect);
      return;
    case "activated":
      validateActivated(cardId, effect);
      return;
    case "token":
      validateToken(cardId, effect);
      return;
    case "special":
      validateSpecial(cardId, effect);
      return;
    case "damageBonus":
      requireNonNegativeAmount(cardId, effect.type, effect.amount);
      if (effect.condition !== undefined) {
        validateCondition(cardId, effect.condition);
      }
      return;
    case "healBonus":
    case "damageAttackable":
    case "damageNeighbours":
    case "damageAttacker":
      requireNonNegativeAmount(cardId, effect.type, effect.amount);
      return;
    case "preventDamage":
      if (effect.scope !== "turn" && effect.scope !== "instance") {
        throw new Error(`Card "${cardId}" effect "preventDamage" needs scope "turn" or "instance"`);
      }
      if (effect.cost !== undefined) {
        validateCost(cardId, effect.cost);
      }
      return;
    case "rerollOtherDie":
      if (effect.discardOn !== undefined) {
        validateFace(cardId, effect.discardOn);
      }
      return;
    case "changeDie":
      if (typeof effect.anyResult !== "boolean") {
        throw new Error(`Card "${cardId}" effect "changeDie" needs a boolean anyResult`);
      }
      if (effect.anyResult) {
        if (effect.to !== undefined) {
          throw new Error(
            `Card "${cardId}" effect "changeDie" with anyResult must not name a face`,
          );
        }
      } else {
        validateFace(cardId, effect.to);
      }
      return;
    case "rerollFaces":
      if (!Array.isArray(effect.faces) || effect.faces.length === 0) {
        throw new Error(`Card "${cardId}" effect "rerollFaces" needs at least one face`);
      }
      for (const face of effect.faces) {
        validateFace(cardId, face);
      }
      return;
    case "peekDeck":
      requirePositiveAmount(cardId, effect.type, effect.count);
      return;
    case "energyBank":
      requirePositiveAmount(cardId, effect.type, effect.perTurn);
      return;
    case "healOther":
      requirePositiveAmount(cardId, effect.type, effect.energyPerLife);
      return;
    case "gainVpPerEnergy":
      requirePositiveAmount(cardId, effect.type, effect.amount);
      requirePositiveAmount(cardId, effect.type, effect.per);
      return;
    default: {
      const unreachable: never = effect;
      throw new Error(`Card "${cardId}" has an unhandled effect ${JSON.stringify(unreachable)}`);
    }
  }
}

function validateTrigger(cardId: string, effect: Extract<CardEffect, { type: "trigger" }>): void {
  if (!TRIGGER_EVENTS.has(effect.on)) {
    throw new Error(`Card "${cardId}" uses unknown trigger event "${effect.on}"`);
  }
  if (effect.condition !== undefined) {
    validateCondition(cardId, effect.condition);
  }
  if (effect.choice !== undefined) {
    validateChoice(cardId, effect.choice);
  }
  validateOrderedEffects(cardId, effect.effects, "trigger");
}

function validateActivated(
  cardId: string,
  effect: Extract<CardEffect, { type: "activated" }>,
): void {
  if (effect.timing !== "anyTime" && effect.timing !== "buying") {
    throw new Error(`Card "${cardId}" has unknown activation timing "${effect.timing}"`);
  }
  if (effect.cost !== undefined) {
    validateCost(cardId, effect.cost);
  }
  if (effect.choice !== undefined) {
    validateChoice(cardId, effect.choice);
  }
  if (effect.discardWhenUsed !== undefined && typeof effect.discardWhenUsed !== "boolean") {
    throw new Error(`Card "${cardId}" effect "activated" needs a boolean discardWhenUsed`);
  }
  if (effect.oncePerTurn !== undefined && typeof effect.oncePerTurn !== "boolean") {
    throw new Error(`Card "${cardId}" effect "activated" needs a boolean oncePerTurn`);
  }
  validateOrderedEffects(cardId, effect.effects, "activated");
}

function validateToken(cardId: string, effect: Extract<CardEffect, { type: "token" }>): void {
  if (!TOKEN_KINDS.has(effect.token)) {
    throw new Error(`Card "${cardId}" uses unknown token kind "${effect.token}"`);
  }
  requirePositiveAmount(cardId, effect.type, effect.amount);
  if (effect.target !== "self" && effect.target !== "attacked") {
    throw new Error(`Card "${cardId}" effect "token" needs target "self" or "attacked"`);
  }
}

function validateSpecial(cardId: string, effect: Extract<CardEffect, { type: "special" }>): void {
  if (!SPECIAL_KINDS.has(effect.special)) {
    throw new Error(`Card "${cardId}" uses unknown special kind "${effect.special}"`);
  }
  if (effect.dicePenalty !== undefined) {
    if (effect.special !== "extraTurn") {
      throw new Error(`Card "${cardId}" names dicePenalty on a non-extra-turn special`);
    }
    requireNonNegativeAmount(cardId, "special.dicePenalty", effect.dicePenalty);
  }
}

function validateCondition(cardId: string, condition: TriggerCondition): void {
  if (typeof condition !== "object" || condition === null || !CONDITION_KINDS.has(condition.kind)) {
    throw new Error(`Card "${cardId}" uses an unknown trigger condition`);
  }
  switch (condition.kind) {
    case "pattern":
      if (!Array.isArray(condition.faces) || condition.faces.length === 0) {
        throw new Error(`Card "${cardId}" pattern condition needs at least one face`);
      }
      for (const face of condition.faces) {
        validateFace(cardId, face);
      }
      if (condition.exact !== undefined && typeof condition.exact !== "boolean") {
        throw new Error(`Card "${cardId}" pattern condition needs a boolean exact`);
      }
      return;
    case "lifeLostAtLeast":
      requirePositiveAmount(cardId, "condition.lifeLostAtLeast", condition.amount);
      return;
    case "energyAtMost":
      requireNonNegativeAmount(cardId, "condition.energyAtMost", condition.amount);
      return;
    case "fewestVp":
    case "noDamageDealt":
    case "inTokyo":
      return;
    default: {
      const unreachable: never = condition;
      throw new Error(`Card "${cardId}" has an unhandled condition ${JSON.stringify(unreachable)}`);
    }
  }
}

function validateChoice(
  cardId: string,
  choice: { readonly kind: ChoiceKind; readonly optional: boolean },
): void {
  if (typeof choice !== "object" || choice === null) {
    throw new Error(`Card "${cardId}" has a malformed choice`);
  }
  if (!CHOICE_KINDS.has(choice.kind)) {
    throw new Error(`Card "${cardId}" uses unknown choice kind "${choice.kind}"`);
  }
  if (typeof choice.optional !== "boolean") {
    throw new Error(`Card "${cardId}" choice "${choice.kind}" needs a boolean optional`);
  }
}

function validateCost(cardId: string, cost: EnergyCost): void {
  if (typeof cost !== "object" || cost === null) {
    throw new Error(`Card "${cardId}" has a malformed Energy cost`);
  }
  requireNonNegativeAmount(cardId, "cost.energy", cost.energy);
}

function validateOrderedEffects(
  cardId: string,
  effects: readonly CardEffect[],
  owner: "trigger" | "activated",
): void {
  if (!Array.isArray(effects) || effects.length === 0) {
    throw new Error(`Card "${cardId}" ${owner} needs at least one effect`);
  }
  for (const nested of effects) {
    validateEffect(cardId, nested);
  }
}

function validateFace(cardId: string, face: unknown): void {
  if (typeof face !== "string" || !FACES.has(face)) {
    throw new Error(`Card "${cardId}" names unknown die face "${String(face)}"`);
  }
}

function requireNonNegativeAmount(cardId: string, type: string, amount: number): void {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new Error(`Card "${cardId}" effect "${type}" needs a non-negative amount`);
  }
}

function requirePositiveAmount(cardId: string, type: string, amount: number): void {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error(`Card "${cardId}" effect "${type}" needs a positive amount`);
  }
}
