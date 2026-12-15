import { validateContentPack } from "./content.js";
import type {
  CardDefinition,
  CardEffect,
  ChoiceKind,
  Command,
  ContentPack,
  Decision,
  DecisionAnswer,
  DecisionResponse,
  Face,
  GameSeat,
  GameState,
  MonsterState,
  MonsterTokens,
  PendingDecision,
  Place,
  ResumeStep,
  Rng,
  Standing,
  TokenKind,
  TriggerCondition,
  TriggerEffect,
  TriggerEvent,
  YieldPrompt,
  YieldResponse,
} from "./types.js";

const BASE_DICE = 6;
const MAX_DICE = 8;
const MIN_DICE = 1;
const THROWS_PER_TURN = 3;
const SHOP_SLOTS = 3;
const SWEEP_COST = 2;

const NO_TOKENS: MonsterTokens = { poison: 0, shrink: 0, smoke: 0 };

/** Creates the initial Game. Throws on an invalid pack or Seat setup. */
export function createGame(seats: readonly GameSeat[], pack: ContentPack, rng: Rng): GameState {
  validateContentPack(pack);
  validateSeats(seats);

  const monsterById = new Map(pack.monsters.map((monster) => [monster.id, monster]));
  const order = [...seats].sort((left, right) => left.seat - right.seat);
  const monsters: MonsterState[] = order.map(({ seat, monsterId }) => {
    const definition = monsterById.get(monsterId);
    if (definition === undefined) {
      throw new Error(`Monster "${monsterId}" is not in ContentPack "${pack.id}"`);
    }
    return {
      seat,
      monsterId,
      life: definition.baseLife,
      maxLife: definition.baseLife,
      vp: 0,
      energy: 0,
      place: "outside",
      keeps: [],
      eliminated: false,
    };
  });

  const firstSeat = monsters[rng.nextInt(monsters.length)]?.seat;
  if (firstSeat === undefined) {
    throw new Error("cannot choose a first Seat in an empty Game");
  }

  const deck = shuffle(
    pack.cards.map((card) => card.id),
    rng,
  );
  const shop = fillShop(deck);

  return {
    contentPack: pack.id,
    monsters,
    firstSeat,
    turn: { seat: firstSeat, number: 1 },
    phase: "awaitingRoll",
    dice: [],
    rollsUsed: 0,
    prompt: null,
    decisions: [],
    pendingDecisions: [],
    resume: [],
    extraTurns: [],
    shields: [],
    extraRerolls: 0,
    usedThisTurn: [],
    damageDealt: [],
    peeked: null,
    decisionSerial: 0,
    yieldLeaves: [],
    yieldVacated: [],
    shop: shop.shop,
    deck: shop.deck,
    discard: [],
    result: null,
    eliminations: [],
  };
}

/** Applies one Command. An illegal Command returns the Game unchanged. */
export function step(game: GameState, command: Command, pack: ContentPack, rng: Rng): GameState {
  switch (command.type) {
    case "roll":
      return roll(game, command, pack, rng);
    case "commitRoll":
      return commitRoll(game, command, pack, rng);
    case "answerPrompt":
      return answerPrompt(game, command, pack, rng);
    case "answerDecision":
      return answerDecision(game, command, pack, rng);
    case "activate":
      return activate(game, command, pack, rng);
    case "endTurn":
      return endTurn(game, command, pack, rng);
    case "buy":
      return buy(game, command, pack, rng);
    case "sweep":
      return sweep(game, command, pack, rng);
    default: {
      // Exhaustiveness: if the union gains a member, this stops compiling. A
      // malformed runtime Command is illegal and changes nothing.
      command satisfies never;
      return game;
    }
  }
}

function roll(
  game: GameState,
  command: { readonly type: "roll"; readonly seat?: number; readonly reroll: readonly number[] },
  pack: ContentPack,
  rng: Rng,
): GameState {
  if (game.phase !== "awaitingRoll" || game.result !== null || !actsAs(command, game.turn.seat)) {
    return game;
  }

  if (game.rollsUsed === 0) {
    if (command.reroll.length !== 0) {
      return game;
    }
    const dice: Face[] = [];
    for (let index = 0; index < diceCount(game, game.turn.seat, pack); index += 1) {
      dice.push(rollFace(rng));
    }
    return { ...game, dice, rollsUsed: 1 };
  }

  if (!isRerollSet(command.reroll, game.dice.length)) {
    return game;
  }
  const reroll = [...command.reroll].sort((left, right) => left - right);
  // Background Dweller: rerolling only the named face is free and unlimited.
  const free = isFreeReroll(game, game.turn.seat, pack, reroll);
  let next = game;
  let spentSmoke = false;
  if (!free && game.rollsUsed >= throwsPerTurn(game, game.turn.seat, pack)) {
    // Smoke Cloud: a charge buys one reroll past the normal throws.
    const spent = spendSmoke(game, game.turn.seat, pack);
    if (spent === null) {
      return game;
    }
    next = spent;
    spentSmoke = true;
  }
  const dice = [...next.dice];
  for (const index of reroll) {
    dice[index] = rollFace(rng);
  }
  const rollsUsed = free || spentSmoke ? next.rollsUsed : next.rollsUsed + 1;
  return { ...next, dice, rollsUsed };
}

/** The faces a Keep lets this Monster reroll for free (Background Dweller). */
function rerollableFaces(game: GameState, seat: number, pack: ContentPack): ReadonlySet<Face> {
  const faces = new Set<Face>();
  for (const effect of keptEffects(game, seat, pack)) {
    if (effect.type === "rerollFaces") {
      for (const face of effect.faces) {
        faces.add(face);
      }
    }
  }
  return faces;
}

function isFreeReroll(
  game: GameState,
  seat: number,
  pack: ContentPack,
  reroll: readonly number[],
): boolean {
  const faces = rerollableFaces(game, seat, pack);
  if (faces.size === 0) {
    return false;
  }
  return reroll.every((index) => {
    const face = game.dice[index];
    return face !== undefined && faces.has(face);
  });
}

function rollFace(rng: Rng): Face {
  const faces: readonly Face[] = ["1", "2", "3", "heart", "energy", "smash"];
  return faces[rng.nextInt(faces.length)] as Face;
}

function isFace(value: string): value is Face {
  return (
    value === "1" ||
    value === "2" ||
    value === "3" ||
    value === "heart" ||
    value === "energy" ||
    value === "smash"
  );
}

/** The server authorizes the Seat; an explicit mismatch is still illegal here. */
function actsAs(command: { readonly seat?: number }, seat: number): boolean {
  return command.seat === undefined || command.seat === seat;
}

function isRerollSet(reroll: readonly number[], diceCount: number): boolean {
  if (reroll.length === 0) {
    return false;
  }
  const seen = new Set<number>();
  for (const index of reroll) {
    if (!Number.isInteger(index) || index < 0 || index >= diceCount || seen.has(index)) {
      return false;
    }
    seen.add(index);
  }
  return true;
}

function commitRoll(
  game: GameState,
  command: { readonly type: "commitRoll"; readonly seat?: number },
  pack: ContentPack,
  rng: Rng,
): GameState {
  if (
    game.phase !== "awaitingRoll" ||
    game.result !== null ||
    !actsAs(command, game.turn.seat) ||
    game.rollsUsed === 0
  ) {
    return game;
  }

  // Psychic Probe and any other `otherRoll` reactor answer before the dice
  // resolve (ADR-0026); the resolve then resumes from the stored continuation.
  const reactions = otherRollDecisions(game, pack);
  if (reactions.decisions.length > 0) {
    return settle(
      {
        ...reactions.game,
        pendingDecisions: [...(game.pendingDecisions ?? []), ...reactions.decisions],
        resume: [...(game.resume ?? []), { kind: "resolveRoll", seat: game.turn.seat }],
      },
      pack,
      rng,
    );
  }
  // A reaction without a pause can still mutate the Game before the resolve.
  return settle(resolveRoll(reactions.game, pack, rng), pack, rng);
}

function buy(
  game: GameState,
  command: {
    readonly type: "buy";
    readonly seat?: number;
    readonly slot: number;
    readonly energy?: number;
  },
  pack: ContentPack,
  rng: Rng,
): GameState {
  if (
    game.phase !== "buying" ||
    game.result !== null ||
    !actsAs(command, game.turn.seat) ||
    !Number.isInteger(command.slot) ||
    command.slot < 0 ||
    command.slot >= SHOP_SLOTS
  ) {
    return game;
  }

  const cardId = game.shop[command.slot];
  if (cardId === null || cardId === undefined) {
    return game;
  }
  const definition = cardDefinition(pack, cardId);
  const buyer = monsterAt(game, game.turn.seat);
  if (definition === undefined || buyer.eliminated) {
    return game;
  }

  const cost = effectiveCardCost(game, buyer.seat, cardId, pack);
  if (cost === null || buyer.energy < cost) {
    return game;
  }

  // Battery Monster loads the reserve onto the card; the bank matches it.
  const bank = definition.effects.find((effect) => effect.type === "energyBank");
  const load = command.energy ?? 0;
  if (!Number.isInteger(load) || load < 0) {
    return game;
  }
  if (bank === undefined && load !== 0) {
    return game;
  }
  if (load > buyer.energy - cost) {
    return game;
  }

  let next = completePurchase(game, buyer.seat, cardId, cost, load, pack, rng);
  next = refillShopSlot(next, command.slot);
  // Opportunist and any other `reveal` listener see the new card.
  next = fireReveal(next, pack, rng, next.shop[command.slot] ?? null, command.slot);
  next = applyBayClosure(next);

  const lastStanding = finishIfLastStanding(next);
  if (lastStanding !== null) {
    return lastStanding;
  }

  // A purchase that eliminates the buyer ends their turn (docs/protocol.md).
  if (monsterAt(next, buyer.seat).eliminated) {
    return settle(advanceTurn(next, pack, rng), pack, rng);
  }
  return settle(pauseWith(next, { kind: "buying" }), pack, rng);
}

function sweep(
  game: GameState,
  command: { readonly type: "sweep"; readonly seat?: number },
  pack: ContentPack,
  rng: Rng,
): GameState {
  if (game.phase !== "buying" || game.result !== null || !actsAs(command, game.turn.seat)) {
    return game;
  }
  const current = monsterAt(game, game.turn.seat);
  const cards = game.shop.filter((card): card is string => card !== null);
  if (current.eliminated || current.energy < SWEEP_COST || cards.length === 0) {
    return game;
  }

  let next = updateMonster(game, current.seat, (monster) => ({
    ...monster,
    energy: monster.energy - SWEEP_COST,
  }));
  next = { ...next, discard: [...next.discard, ...cards] };

  const deck = [...next.deck];
  const shop: (string | null)[] = [];
  for (let slot = 0; slot < SHOP_SLOTS; slot += 1) {
    shop.push(deck.shift() ?? null);
  }
  next = { ...next, shop, deck };
  for (let slot = 0; slot < SHOP_SLOTS; slot += 1) {
    next = fireReveal(next, pack, rng, next.shop[slot] ?? null, slot);
  }
  return settle(pauseWith(next, { kind: "buying" }), pack, rng);
}

function endTurn(
  game: GameState,
  command: { readonly type: "endTurn"; readonly seat?: number },
  pack: ContentPack,
  rng: Rng,
): GameState {
  if (game.phase !== "buying" || game.result !== null || !actsAs(command, game.turn.seat)) {
    return game;
  }
  const current = monsterAt(game, game.turn.seat);
  if (current.eliminated || current.life <= 0) {
    const lastStanding = finishIfLastStanding(game);
    if (lastStanding !== null) {
      return lastStanding;
    }
    return settle(advanceTurn(game, pack, rng), pack, rng);
  }

  let next = game;

  // Poison ticks at the end of the poisoned Monster's own turn (ADR-0026).
  const poison = current.tokens?.poison ?? 0;
  if (poison > 0) {
    next = damageMonster(next, current.seat, poison, pack, rng, current.seat).game;
    if (next.result !== null) {
      return next;
    }
    if (monsterAt(next, current.seat).eliminated) {
      const lastStanding = finishIfLastStanding(next);
      if (lastStanding !== null) {
        return lastStanding;
      }
      return settle(advanceTurn(next, pack, rng), pack, rng);
    }
  }

  // End-of-turn triggers belong to the acting Seat, in Keep order (ADR-0026).
  next = fireTriggerEvent(next, pack, rng, "endOfTurn", current.seat, {});

  // The 20-VP win is checked after end-of-turn effects, before an extra turn.
  if ((monsterAt(next, current.seat).vp ?? 0) >= 20) {
    return crown(next, current.seat);
  }

  if ((next.pendingDecisions ?? []).length > 0) {
    return settle(
      {
        ...next,
        resume: [...(next.resume ?? []), { kind: "advanceTurn" }],
      },
      pack,
      rng,
    );
  }
  return settle(advanceTurn(next, pack, rng), pack, rng);
}

/** Appends a Seat to the elimination order once; standings reverse it. */
function recordElimination(game: GameState, seat: number): GameState {
  if (game.eliminations.includes(seat)) {
    return game;
  }
  return { ...game, eliminations: [...game.eliminations, seat] };
}

/**
 * Eliminates a Monster outside the dice (policy Abandon). The outcome is the
 * same as reaching 0 Life Points: out of the Game, keeps discarded, Tokyo
 * emptied. A Decision it owned disappears, an active Turn passes, and the last
 * standing Monster crowns immediately. It Has a Child does not save an Abandon:
 * the Operator left the table.
 */
export function eliminateMonster(
  game: GameState,
  seat: number,
  pack?: ContentPack,
  rng: Rng = noRollRng,
): GameState {
  const monster = monsterAt(game, seat);
  if (game.result !== null || monster.eliminated) {
    return game;
  }

  // An Abandon passes the Turn like any other end of Turn. Start-of-turn
  // triggers, the Mimic offer, and the Duel reward need the same pack/RNG the
  // normal path injects, but another Seat's pending Decisions must survive the
  // Turn reset rather than being silently cleared.
  const keptPending = (game.pendingDecisions ?? []).filter((decision) => decision.seat !== seat);
  const keptYields = (game.decisions ?? []).filter((decision) => decision.seat !== seat);

  let next = updateMonster(game, seat, (current) => ({
    ...current,
    life: 0,
    eliminated: true,
    place: "outside" as const,
    tokens: undefined,
    mimic: undefined,
  }));
  next = recordElimination(next, seat);
  next = discardKeeps(next, seat);
  next = applyBayClosure(next);
  next = dropSeatPauses(next, seat);

  const decisions = next.decisions ?? [];
  if (decisions.some((decision) => decision.seat === seat)) {
    // An Abandon is not a Wound: drop that Decision, keep the other defenders'.
    const remaining = decisions.filter((decision) => decision.seat !== seat);
    next = {
      ...next,
      phase: remaining.length > 0 ? "awaitingYield" : "buying",
      prompt: projectPrompt(remaining),
      decisions: remaining,
      yieldLeaves: remaining.length > 0 ? (next.yieldLeaves ?? []) : [],
      yieldVacated: remaining.length > 0 ? (next.yieldVacated ?? []) : [],
    };
  } else if (next.prompt?.seat === seat) {
    next = {
      ...next,
      phase: "buying",
      prompt: null,
      decisions: [],
      yieldLeaves: [],
      yieldVacated: [],
    };
  }

  const lastStanding = finishIfLastStanding(next);
  if (lastStanding !== null) {
    return lastStanding;
  }

  if (next.turn.seat !== seat) {
    return next;
  }
  let advanced = advanceTurn(next, pack, rng);
  if (advanced.result === null && (keptPending.length > 0 || keptYields.length > 0)) {
    advanced = {
      ...advanced,
      phase: "awaitingYield",
      decisions: [...(advanced.decisions ?? []), ...keptYields],
      pendingDecisions: [...(advanced.pendingDecisions ?? []), ...keptPending],
      prompt: projectPrompt([...(advanced.decisions ?? []), ...keptYields]),
    };
    if (pack !== undefined) {
      advanced = settle(advanced, pack, rng);
    }
  }
  return advanced;
}

/** Passes the Turn clockwise, starts an extra turn, or crowns the winner. */
function advanceTurn(game: GameState, pack?: ContentPack, rng: Rng = noRollRng): GameState {
  const current = monsterAt(game, game.turn.seat);
  const grants = game.extraTurns ?? [];
  const grantIndex = current.eliminated
    ? -1
    : grants.findIndex((grant) => grant.seat === current.seat);

  if (grantIndex >= 0) {
    const grant = grants[grantIndex];
    if (grant !== undefined) {
      const extraTurns = grants.filter((_, index) => index !== grantIndex);
      return startTurn(
        { ...game, extraTurns },
        current.seat,
        game.turn.number + 1,
        grant.dicePenalty,
        pack,
        rng,
      );
    }
  }

  const nextSeat = nextLivingSeat(game, current.seat);
  if (nextSeat === null) {
    return crown(game, current.eliminated ? null : current.seat);
  }
  return startTurn(game, nextSeat, game.turn.number + 1, 0, pack, rng);
}

/** Opens one Turn: start-of-turn payout, Tokyo VP, then start triggers. */
function startTurn(
  game: GameState,
  seat: number,
  number: number,
  dicePenalty: number,
  pack: ContentPack | undefined,
  rng: Rng,
): GameState {
  let next: GameState = {
    ...game,
    turn: { seat, number, ...(dicePenalty > 0 ? { dicePenalty } : {}) },
    phase: "awaitingRoll",
    dice: [],
    rollsUsed: 0,
    prompt: null,
    decisions: [],
    pendingDecisions: [],
    resume: [],
    yieldLeaves: [],
    yieldVacated: [],
    shields: [],
    extraRerolls: 0,
    usedThisTurn: [],
    damageDealt: [],
    peeked: null,
  };

  // Battery Monster pays out at the owner's start of turn, then empties.
  next = payEnergyBank(next, seat);

  // Starting a Turn in Tokyo scores; a Duel grants 1 Energy instead of 2 VP.
  const nextMonster = monsterAt(next, seat);
  if (nextMonster.place === "city" || nextMonster.place === "bay") {
    const duel = next.monsters.length === 2;
    if (!duel) {
      next = updateMonster(next, seat, (monster) => ({ ...monster, vp: monster.vp + 2 }));
    } else if (pack === undefined) {
      next = updateMonster(next, seat, (monster) => ({
        ...monster,
        energy: monster.energy + 1,
      }));
    } else {
      next = gainEnergy(next, seat, 1, pack, rng, true);
    }
  }

  if (pack !== undefined) {
    // Acid Attack, Urbavore, and any other start-of-turn listener.
    next = fireTriggerEvent(next, pack, rng, "startOfTurn", seat, {});

    // Mimic may spend 1 Energy to move its token at the start of the turn.
    next = queueMimicChange(next, seat, pack);
    const lastStanding = finishIfLastStanding(next);
    if (lastStanding !== null) {
      return lastStanding;
    }
    return settle(pauseWith(next, { kind: "awaitingRoll" }), pack, rng);
  }
  return next;
}

/**
 * Takes `perTurn` Energy off a Battery Monster at the owner's start of turn and
 * discards the Keep once the card holds none. The bank matches every cube the
 * buyer loaded, so the card starts with twice the load (ADR-0016). Moved Energy
 * is not gained Energy and never triggers Friend of Children.
 */
function payEnergyBank(game: GameState, seat: number): GameState {
  const bank = monsterAt(game, seat).energyBank;
  if (bank === undefined) {
    return game;
  }
  const payout = Math.min(bank.perTurn, bank.energy);
  let next = updateMonster(game, seat, (monster) => ({
    ...monster,
    energy: monster.energy + payout,
  }));
  if (payout < bank.energy) {
    return updateMonster(next, seat, (monster) => ({
      ...monster,
      energyBank: { ...bank, energy: bank.energy - payout },
    }));
  }
  next = updateMonster(next, seat, (monster) => ({
    ...monster,
    keeps: monster.keeps.filter((cardId) => cardId !== bank.cardId),
    energyBank: undefined,
  }));
  return { ...next, discard: [...next.discard, bank.cardId] };
}

function nextLivingSeat(game: GameState, seat: number): number | null {
  const ordered = [...game.monsters].sort((left, right) => left.seat - right.seat);
  const index = ordered.findIndex((monster) => monster.seat === seat);
  if (index < 0) {
    return null;
  }
  for (let offset = 1; offset <= ordered.length; offset += 1) {
    const candidate = ordered[(index + offset) % ordered.length];
    if (candidate !== undefined && !candidate.eliminated) {
      return candidate.seat;
    }
  }
  return null;
}

function answerPrompt(
  game: GameState,
  command: {
    readonly type: "answerPrompt";
    readonly seat?: number;
    readonly promptId: string;
    readonly choice: "stay" | "leave";
  },
  pack: ContentPack,
  rng: Rng,
): GameState {
  const prompt = game.prompt;
  if (
    game.phase !== "awaitingYield" ||
    game.result !== null ||
    prompt === null ||
    command.promptId !== prompt.id ||
    !actsAs(command, prompt.seat)
  ) {
    return game;
  }

  // v1 states built outside the engine may carry only `prompt`.
  if (game.decisions === undefined || game.decisions.length === 0) {
    return answerLegacyPrompt(game, prompt, command.choice);
  }
  return answerYield(game, prompt.id, command.choice, pack, rng);
}

function answerDecision(
  game: GameState,
  command: {
    readonly type: "answerDecision";
    readonly seat?: number;
    readonly decisionId: string;
    readonly response: DecisionResponse;
    readonly answer?: DecisionAnswer;
  },
  pack: ContentPack,
  rng: Rng,
): GameState {
  if (game.result !== null) {
    return game;
  }

  const yields = game.decisions ?? [];
  const yieldDecision = yields.find((candidate) => candidate.id === command.decisionId);
  if (yieldDecision !== undefined) {
    if (command.response !== "stay" && command.response !== "leave") {
      return game;
    }
    return answerYield(game, command.decisionId, command.response, pack, rng, command.seat);
  }

  const pending = (game.pendingDecisions ?? []).find(
    (candidate) => candidate.id === command.decisionId,
  );
  if (pending === undefined) {
    return game;
  }
  if (command.seat !== undefined && command.seat !== pending.seat) {
    return game;
  }
  if (!pending.responses.includes(command.response)) {
    return game;
  }
  if (!pendingAnswerIsValid(game, pending, command)) {
    return game;
  }

  let next = applyPendingAnswer(game, pending, command, pack, rng);
  next = {
    ...next,
    pendingDecisions: (next.pendingDecisions ?? []).filter(
      (candidate) => candidate.id !== command.decisionId,
    ),
  };
  return settle(next, pack, rng);
}

/** Records one Yield response, then resumes once the whole pause is answered. */
function answerYield(
  game: GameState,
  decisionId: string,
  response: YieldResponse,
  pack: ContentPack,
  rng: Rng,
  seat?: number,
): GameState {
  if (game.phase !== "awaitingYield" || game.result !== null) {
    return game;
  }
  const decisions = game.decisions ?? [];
  const decision = decisions.find((candidate) => candidate.id === decisionId);
  if (decision === undefined || (seat !== undefined && seat !== decision.seat)) {
    return game;
  }

  let next = game;
  if (response === "leave") {
    next = { ...next, yieldLeaves: [...(next.yieldLeaves ?? []), decision.seat] };
    // Burrowing reacts to the Yield, not to the Wound.
    next = fireTriggerEvent(next, pack, rng, "yield", decision.seat, {
      attacker: decision.attacker ?? game.turn.seat,
    });
  } else if (hasKeptEffect(next, decision.seat, pack, "noYieldDamage")) {
    // Jets defers the Wound until the defender answers; staying takes it.
    next = applyDeferredWound(
      next,
      decision.seat,
      decision.wounds,
      pack,
      rng,
      decision.attacker ?? game.turn.seat,
    );
    if (monsterAt(next, decision.seat).eliminated) {
      next = { ...next, yieldVacated: [...(next.yieldVacated ?? []), decision.place] };
    }
  }

  const remaining = decisions.filter((candidate) => candidate.id !== decisionId);
  if (remaining.length > 0) {
    return { ...next, decisions: remaining, prompt: projectPrompt(remaining) };
  }
  return settle(pauseWith(resolveYields(next), { kind: "buying" }), pack, rng);
}

/** The v1 `prompt` is the first pending Decision with its v2-only Place dropped. */
function projectPrompt(decisions: readonly Decision[]): YieldPrompt | null {
  const first = decisions[0];
  if (first === undefined) {
    return null;
  }
  return {
    id: first.id,
    seat: first.seat,
    kind: first.kind,
    attack: first.attack,
    wounds: first.wounds,
  };
}

/** Resolves a completed Yield batch, then lets the attacker enter last. */
function resolveYields(game: GameState): GameState {
  const leaves = game.yieldLeaves ?? [];
  // The leavers still stand in their original Places; capture them before any
  // Bay closure moves an occupant.
  const vacated = [
    ...leaves.map((seat) => monsterAt(game, seat).place),
    ...(game.yieldVacated ?? []),
  ].filter((place): place is "city" | "bay" => place === "city" || place === "bay");

  // A deferred Wound may have eliminated a defender; close the Bay before entry.
  let next = applyBayClosure(game);

  let target: Place | null = null;
  if (vacated.length >= 2) {
    target = "city";
  } else if (vacated.length === 1) {
    target = vacated[0] ?? null;
  }

  for (const seat of leaves) {
    next = updateMonster(next, seat, (monster) => ({ ...monster, place: "outside" }));
  }

  const lastStanding = finishIfLastStanding(next);
  if (lastStanding !== null) {
    return lastStanding;
  }

  const attacker = monsterAt(next, game.turn.seat);
  if (
    target !== null &&
    attacker.place === "outside" &&
    !attacker.eliminated &&
    placeIsFree(next, target)
  ) {
    next = grantEntry(next, attacker.seat, target);
  }

  // 5–6 players: an Outside attacker that took no vacated Place still enters
  // Tokyo when a Place is free — City first, then the Bay. This is the
  // rulebook's "if Tokyo City is occupied, but Tokyo Bay is empty, you must
  // enter Tokyo Bay"; without it the Bay could never fill by legal play.
  const unplaced = monsterAt(next, attacker.seat);
  if (unplaced.place === "outside" && !unplaced.eliminated) {
    next = enterTokyo(next, unplaced.seat);
  }
  return {
    ...next,
    phase: "buying",
    prompt: null,
    decisions: [],
    yieldLeaves: [],
    yieldVacated: [],
  };
}

function placeIsFree(game: GameState, place: "city" | "bay"): boolean {
  const occupied = game.monsters.some((monster) => !monster.eliminated && monster.place === place);
  return !occupied && (place === "city" || bayIsOpen(game));
}

/** Answers a hand-built v1 state that has a Prompt but no v2 Decisions. */
function answerLegacyPrompt(
  game: GameState,
  prompt: YieldPrompt,
  choice: YieldResponse,
): GameState {
  if (choice === "stay") {
    return { ...game, phase: "buying", prompt: null };
  }

  // Yield still suffers the Wound; the attacker takes the vacated place last.
  let next = updateMonster(game, prompt.seat, (monster) => ({ ...monster, place: "outside" }));
  next = enterTokyo(next, game.turn.seat);
  return { ...next, phase: "buying", prompt: null };
}

/**
 * ADR-0012/ADR-0026: numbered sets, Energy, Hearts, roll patterns, the whole
 * Attack as one batch (with its damage reactions), the attack reactions, then
 * the Yield decision, then Tokyo entry as the last action.
 */
function resolveRoll(game: GameState, pack: ContentPack, rng: Rng): GameState {
  const roller = monsterAt(game, game.turn.seat);
  const rollerPlace = roller.place;
  const hitAll = hasKeptEffect(game, roller.seat, pack, "attacksHitAll");

  let vpGain = 0;
  let energyGain = 0;
  let hearts = 0;
  let smash = 0;
  const numbered: Record<"1" | "2" | "3", number> = { "1": 0, "2": 0, "3": 0 };
  for (const face of game.dice) {
    if (face === "1" || face === "2" || face === "3") numbered[face] += 1;
    else if (face === "energy") energyGain += 1;
    else if (face === "heart") hearts += 1;
    else if (face === "smash") smash += 1;
  }
  // A numbered face scores only as a triple: three 3s are 3 VP, not 9, and
  // each die beyond the triple adds one more (ADR-0012's "numbered sets").
  for (const value of ["1", "2", "3"] as const) {
    const count = numbered[value];
    if (count >= 3) vpGain += Number(value) + (count - 3);
  }

  let next = updateMonster(game, roller.seat, (monster) => {
    const healing =
      monster.place === "outside" && hearts > 0
        ? hearts + passiveAmount(game, roller.seat, pack, "healBonus")
        : 0;
    return {
      ...monster,
      vp: monster.vp + vpGain,
      life: Math.min(monster.maxLife, monster.life + healing),
    };
  });

  // In Tokyo a heart cannot heal; spend it on a Poison or Shrink counter.
  if (rollerPlace !== "outside" && hearts > 0) {
    next = updateMonster(next, roller.seat, (monster) => spendHeartsOnTokens(monster, hearts));
  }

  // Friend of Children sees one Energy-gain event per roll, not one per cube.
  next = gainEnergy(next, roller.seat, energyGain, pack, rng, true);

  // Roll-pattern triggers resolve before the Attack, in Keep acquisition order.
  next = fireTriggerEvent(next, pack, rng, "rollPattern", roller.seat, { dice: game.dice });

  const attack = smash > 0 ? smash + attackBonus(next, roller.seat, pack) : 0;
  /** Monsters that have actually lost Life to this Attack. */
  const wounded: { seat: number; lost: number }[] = [];
  /**
   * Jets defenders whose Wound waits for their Yield answer. They have not lost
   * Life yet, so `attack` listeners (Poison Spit, Shrink Ray) must not see them;
   * they still owe a Yield Decision with the would-be Wound.
   */
  const deferred: { seat: number; lost: number }[] = [];
  const tokyoOccupied = next.monsters.some(
    (monster) => !monster.eliminated && (monster.place === "city" || monster.place === "bay"),
  );
  // A roller outside an empty Tokyo enters instead of damaging, Nova Breath included.
  const canDamage = rollerPlace !== "outside" || tokyoOccupied;
  if (attack > 0 && canDamage) {
    const targets = next.monsters.filter(
      (monster) =>
        !monster.eliminated &&
        monster.seat !== roller.seat &&
        (hitAll || isOtherSideOfTokyo(rollerPlace, monster.place)),
    );
    for (const target of targets) {
      // Jets defers the Wound until the defender answers, so a lethal Attack can
      // still be avoided by leaving Tokyo.
      if (hasKeptEffect(next, target.seat, pack, "noYieldDamage")) {
        const dealt = damageAfterReduction(next, target.seat, attack, pack);
        if (dealt > 0) {
          deferred.push({ seat: target.seat, lost: dealt });
        }
        continue;
      }
      const wound = damageMonster(next, target.seat, attack, pack, rng, roller.seat, {
        // The Attack may open a Yield set; closing the Bay before the defenders
        // answer would move a surviving Bay defender and misreport its Place.
        deferBayClosure: true,
      });
      next = wound.game;
      if (wound.wounded && !monsterAt(next, target.seat).eliminated) {
        wounded.push({ seat: target.seat, lost: wound.lost });
      }
    }
  }

  const lastStanding = finishIfLastStanding(next);
  if (lastStanding !== null) {
    return lastStanding;
  }

  // Attack reactions see the targets that actually lost Life (Poison, Shrink).
  // Jets defenders have not lost Life yet and are deliberately excluded.
  if (attack > 0) {
    next = fireTriggerEvent(next, pack, rng, "attack", roller.seat, {
      attacked: wounded.map((wound) => wound.seat),
    });
  }

  // Every living Monster wounded in Tokyo answers; City and Bay may both be
  // hit. A Jets defender's Wound is still pending, so it answers too even
  // though it has not lost Life.
  const pendingWounds = [...wounded, ...deferred];
  const defenders = clockwiseFrom(next, roller.seat).filter(
    (monster) =>
      !monster.eliminated &&
      (monster.place === "city" || monster.place === "bay") &&
      pendingWounds.some((wound) => wound.seat === monster.seat),
  );
  if (defenders.length > 0) {
    const decisions: Decision[] = defenders.map((defender) => ({
      id: `yield-${next.turn.number}-${defender.seat}`,
      seat: defender.seat,
      kind: "yield",
      attack,
      wounds: pendingWounds.find((wound) => wound.seat === defender.seat)?.lost ?? 0,
      place: defender.place === "bay" ? "bay" : "city",
      attacker: roller.seat,
    }));
    return {
      ...pauseWith(next, { kind: "buying" }),
      phase: "awaitingYield",
      prompt: projectPrompt(decisions),
      decisions,
      yieldLeaves: [],
      yieldVacated: [],
    };
  }

  // Wounds are one batch. With no Yield set open, Bay closes immediately; when
  // Decisions are pending, `resolveYields` closes it after the set, before
  // entry (ADR-0025), so a surviving Bay defender's payload keeps place=bay.
  next = applyBayClosure(next);

  // Entry needs an empty Tokyo; a defender who stayed (even unharmed) blocks it.
  const tokyoStillOccupied = next.monsters.some(
    (monster) => !monster.eliminated && (monster.place === "city" || monster.place === "bay"),
  );
  if (attack > 0 && rollerPlace === "outside" && !tokyoStillOccupied) {
    next = enterTokyo(next, roller.seat);
  }
  return {
    ...pauseWith(next, { kind: "buying" }),
    phase: "buying",
    prompt: null,
    decisions: [],
  };
}

interface DamageResult {
  readonly game: GameState;
  /** True only when at least one Life Point was actually lost. */
  readonly wounded: boolean;
  /** Life Points the defender actually lost, after reduction and the floor. */
  readonly lost: number;
}

/**
 * Applies one damage instance. Armor Plating reduces each instance by 1;
 * Camouflage may prevent further points; then Life is lost and `damaged` and
 * `death` reactions fire (ADR-0026). A card is one instance, and one Attack is
 * one instance per target.
 */
function damageMonster(
  game: GameState,
  seat: number,
  amount: number,
  pack: ContentPack,
  rng: Rng,
  source: number,
  options?: { readonly reduced?: boolean; readonly deferBayClosure?: boolean },
): DamageResult {
  const monster = monsterAt(game, seat);
  if (monster.eliminated || amount <= 0 || (game.shields ?? []).includes(seat)) {
    return { game, wounded: false, lost: 0 };
  }
  const reduced =
    options?.reduced === true ? amount : damageAfterReduction(game, seat, amount, pack);
  const dealt = camouflageDealt(game, seat, reduced, pack, rng);
  if (dealt === 0) {
    return { game, wounded: false, lost: 0 };
  }
  const lost = Math.min(monster.life, dealt);
  const next = applyDamageLife(game, seat, dealt, pack, rng, source, options);
  return { game: next, wounded: true, lost };
}

/** The Life an instance would remove after Armor Plating. */
function damageAfterReduction(
  game: GameState,
  seat: number,
  amount: number,
  pack: ContentPack,
): number {
  return Math.max(0, amount - passiveAmount(game, seat, pack, "damageReduction"));
}

/** Camouflage rolls one die per point and each heart prevents one point. */
function camouflageDealt(
  game: GameState,
  seat: number,
  amount: number,
  pack: ContentPack,
  rng: Rng,
): number {
  if (amount <= 0) {
    return 0;
  }
  const hasCamouflage = activeEffects(game, seat, pack).some(
    ({ effect }) =>
      effect.type === "trigger" &&
      effect.on === "damaged" &&
      effect.effects.some((nested) => nested.type === "damageRollHearts"),
  );
  if (!hasCamouflage) {
    return amount;
  }
  let prevented = 0;
  for (let index = 0; index < amount; index += 1) {
    if (rollFace(rng) === "heart") {
      prevented += 1;
    }
  }
  return Math.max(0, amount - prevented);
}

/**
 * Removes Life, then fires the reactions that need the Monster still in play:
 * `damaged` first, then `death`, then either It Has a Child's revival or the
 * normal elimination.
 */
function applyDamageLife(
  game: GameState,
  seat: number,
  amount: number,
  pack: ContentPack,
  rng: Rng,
  source: number,
  options?: { readonly deferBayClosure?: boolean },
): GameState {
  const monster = monsterAt(game, seat);
  if (monster.eliminated || amount <= 0) {
    return game;
  }
  const life = Math.max(0, monster.life - amount);
  let next = updateMonster(game, seat, (current) => ({ ...current, life }));
  if (source !== seat) {
    next = markDamageDealt(next, source);
  }

  // We're Only Making It Stronger reads the Life actually lost.
  next = fireTriggerEvent(next, pack, rng, "damaged", seat, {
    lost: Math.min(monster.life, amount),
    attacker: source,
  });
  if (life > 0) {
    return next;
  }

  next = updateMonster(next, seat, (current) => ({
    ...current,
    life: 0,
    eliminated: true,
    place: "outside" as const,
  }));
  next = fireTriggerEvent(next, pack, rng, "death", seat, {});
  return resolveDeath(next, seat, pack, options);
}

/** It Has a Child returns a dead Monster; otherwise it is eliminated for good. */
function resolveDeath(
  game: GameState,
  seat: number,
  pack: ContentPack,
  options?: { readonly deferBayClosure?: boolean },
): GameState {
  const monster = monsterAt(game, seat);
  const hasAChild = monster.keeps.some((cardId) =>
    (cardDefinition(pack, cardId)?.effects ?? []).some(
      (effect) => effect.type === "special" && effect.special === "itHasAChild",
    ),
  );
  if (hasAChild) {
    const keeps = monster.keeps;
    const revived = updateMonster(game, seat, (current) => ({
      ...current,
      life: Math.min(10, current.maxLife),
      vp: 0,
      place: "outside" as const,
      eliminated: false,
      keeps: [],
      energyBank: undefined,
      tokens: undefined,
      mimic: undefined,
    }));
    return {
      ...revived,
      discard: [...revived.discard, ...keeps],
      eliminations: revived.eliminations.filter((candidate) => candidate !== seat),
      pendingDecisions: (revived.pendingDecisions ?? []).filter(
        (decision) => decision.seat !== seat,
      ),
    };
  }

  let next = updateMonster(game, seat, (monster) => ({
    ...monster,
    tokens: undefined,
    mimic: undefined,
  }));
  next = recordElimination(next, seat);
  next = discardKeeps(next, seat);
  // An Attack batch defers closure so any surviving Bay defender still answers
  // in the Bay; every other elimination closes immediately (ADR-0025).
  if (options?.deferBayClosure !== true) {
    next = applyBayClosure(next);
  }
  return dropSeatPauses(next, seat);
}

/** Removes every pause and queued extra turn a departing Seat owns. */
function dropSeatPauses(game: GameState, seat: number): GameState {
  return {
    ...game,
    pendingDecisions: (game.pendingDecisions ?? []).filter((decision) => decision.seat !== seat),
    extraTurns: (game.extraTurns ?? []).filter((grant) => grant.seat !== seat),
  };
}

/**
 * A Jets defender's Wound was held back until its Yield answer. Staying applies
 * the already-reduced damage; leaving waives it entirely.
 */
function applyDeferredWound(
  game: GameState,
  seat: number,
  amount: number,
  pack: ContentPack,
  rng: Rng,
  attacker: number,
): GameState {
  return damageMonster(game, seat, amount, pack, rng, attacker, { reduced: true }).game;
}

/** The Attack's extra damage from Keeps whose condition holds for the roller. */
function attackBonus(game: GameState, seat: number, pack: ContentPack): number {
  let total = 0;
  for (const effect of keptEffects(game, seat, pack)) {
    if (effect.type === "damageBonus" && conditionHolds(game, seat, effect.condition)) {
      total += effect.amount;
    }
  }
  return total;
}

/** Static conditions a damage bonus or trigger may carry (ADR-0026). */
function conditionHolds(
  game: GameState,
  seat: number,
  condition: TriggerCondition | undefined,
  context?: EventContext,
): boolean {
  if (condition === undefined) {
    return true;
  }
  switch (condition.kind) {
    case "inTokyo":
      return monsterAt(game, seat).place !== "outside";
    case "pattern":
      return patternHolds(context?.dice ?? game.dice, condition.faces, condition.exact === true);
    case "lifeLostAtLeast":
      return (context?.lost ?? 0) >= condition.amount;
    case "energyAtMost":
      return monsterAt(game, seat).energy <= condition.amount;
    case "fewestVp": {
      const living = game.monsters.filter((monster) => !monster.eliminated);
      const fewest = Math.min(...living.map((monster) => monster.vp));
      return monsterAt(game, seat).vp === fewest;
    }
    case "noDamageDealt":
      return !(game.damageDealt ?? []).includes(seat);
    default: {
      const unreachable: never = condition;
      return unreachable;
    }
  }
}

/** `pattern` is "contains at least this multiset" unless `exact`. */
function patternHolds(dice: readonly Face[], faces: readonly Face[], exact: boolean): boolean {
  const wanted = countFaces(faces);
  const rolled = countFaces(dice);
  for (const [face, count] of wanted) {
    if ((rolled.get(face) ?? 0) < count) {
      return false;
    }
  }
  if (!exact) {
    return true;
  }
  if (dice.length !== faces.length) {
    return false;
  }
  for (const [face, count] of rolled) {
    if ((wanted.get(face) ?? 0) !== count) {
      return false;
    }
  }
  return true;
}

function countFaces(faces: readonly Face[]): Map<Face, number> {
  const counts = new Map<Face, number>();
  for (const face of faces) {
    counts.set(face, (counts.get(face) ?? 0) + 1);
  }
  return counts;
}

/* ------------------------------------------------------------------ *
 * Triggers (ADR-0024, ADR-0026)
 * ------------------------------------------------------------------ */

interface EventContext {
  /** The dice that caused a roll pattern or other-roll reaction. */
  readonly dice?: readonly Face[];
  /** Life the damaged Monster actually lost. */
  readonly lost?: number;
  /** The Seat whose Attack caused the event. */
  readonly attacker?: number;
  /** Seats that actually lost Life to the Attack. */
  readonly attacked?: readonly number[];
  /** The Seat that rolled, for Psychic Probe. */
  readonly roller?: number;
  /** The card that caused the event, when there is one. */
  readonly cardId?: string;
  /** Shop slot a reveal came from. */
  readonly slot?: number;
}

interface SourceEffect {
  readonly cardId: string;
  readonly index: number;
  readonly effect: CardEffect;
}

function isMimicCard(pack: ContentPack, cardId: string): boolean {
  return (cardDefinition(pack, cardId)?.effects ?? []).some(
    (effect) => effect.type === "special" && effect.special === "mimic",
  );
}

/** True when the Monster still has the Mimic Keep that owns its copy. */
function hasMimicCard(pack: ContentPack, monster: MonsterState): boolean {
  return monster.keeps.some((cardId) =>
    (cardDefinition(pack, cardId)?.effects ?? []).some(
      (effect) => effect.type === "special" && effect.special === "mimic",
    ),
  );
}

/** True when this Monster's Mimic copies a Keep that is still in play. */
function isLiveMimic(game: GameState, monster: MonsterState, cardId: string): boolean {
  const mimic = monster.mimic;
  if (mimic === undefined || mimic.cardId !== cardId) {
    return false;
  }
  const owner = game.monsters.find((candidate) => candidate.seat === mimic.seat);
  return owner !== undefined && !owner.eliminated && owner.keeps.includes(mimic.cardId);
}

/** Every effect a Monster currently has, keeps first then a live Mimic copy. */
function activeEffects(game: GameState, seat: number, pack: ContentPack): SourceEffect[] {
  const monster = monsterAt(game, seat);
  const sources: SourceEffect[] = [];
  const push = (cardId: string): void => {
    const card = cardDefinition(pack, cardId);
    if (card === undefined) {
      return;
    }
    for (const [index, effect] of card.effects.entries()) {
      sources.push({ cardId, index, effect });
    }
  };
  for (const cardId of monster.keeps) {
    push(cardId);
  }
  const mimic = monster.mimic;
  if (mimic !== undefined && hasMimicCard(pack, monster)) {
    const owner = game.monsters.find((candidate) => candidate.seat === mimic.seat);
    if (
      owner !== undefined &&
      !owner.eliminated &&
      owner.keeps.includes(mimic.cardId) &&
      !monster.keeps.includes(mimic.cardId)
    ) {
      push(mimic.cardId);
    }
  }
  return sources;
}

/**
 * `death` and `reveal` are heard by every living Monster; `otherRoll` by every
 * Monster except the roller; every other event by the acting Monster only.
 * Listeners resolve clockwise from the event's source, in Keep order.
 */
function triggerSeats(game: GameState, event: TriggerEvent, source: number): number[] {
  if (event === "death" || event === "reveal") {
    return seatOrderFrom(game, source).map((monster) => monster.seat);
  }
  if (event === "otherRoll") {
    return seatOrderFrom(game, source)
      .filter((monster) => monster.seat !== source)
      .map((monster) => monster.seat);
  }
  return [source];
}

/** Fires every matching trigger for one event and returns the settled Game. */
function fireTriggerEvent(
  game: GameState,
  pack: ContentPack,
  rng: Rng,
  event: TriggerEvent,
  source: number,
  context: EventContext,
): GameState {
  let next = game;
  for (const seat of triggerSeats(next, event, source)) {
    const monster = next.monsters.find((candidate) => candidate.seat === seat);
    if (monster === undefined || monster.eliminated) {
      continue;
    }
    const sources = activeEffects(next, seat, pack);
    for (const { cardId, index, effect } of sources) {
      if (next.result !== null) {
        return next;
      }
      if (effect.type !== "trigger" || effect.on !== event) {
        continue;
      }
      const listener = next.monsters.find((candidate) => candidate.seat === seat);
      if (listener === undefined || listener.eliminated) {
        break;
      }
      if (!conditionHolds(next, seat, effect.condition, context)) {
        continue;
      }
      next = applyTrigger(next, seat, cardId, index, effect, pack, rng, context);
    }
  }
  return next;
}

function applyTrigger(
  game: GameState,
  seat: number,
  cardId: string,
  triggerIndex: number,
  effect: TriggerEffect,
  pack: ContentPack,
  rng: Rng,
  context: EventContext,
): GameState {
  // Freeze Time is an optional extra turn even though its data carries no
  // choice; the engine treats a triggered extra turn as opt-in (ADR-0026).
  if (
    effect.choice === undefined &&
    effect.effects.length === 1 &&
    effect.effects[0]?.type === "special" &&
    effect.effects[0].special === "extraTurn"
  ) {
    const penalty = effect.effects[0].dicePenalty ?? 0;
    return queueExtraTurn(game, seat, {
      source: context.attacker ?? seat,
      dicePenalty: (game.turn.dicePenalty ?? 0) + penalty,
      cardId,
    });
  }

  if (effect.choice !== undefined) {
    return queueChoice(game, seat, cardId, triggerIndex, effect, context);
  }

  return applyEffects(game, seat, effect.effects, pack, rng, {
    mode: "trigger",
    source: context.attacker ?? seat,
    cardId,
    triggerIndex,
    ...(context.dice === undefined ? {} : { dice: context.dice }),
    ...(context.attacked === undefined ? {} : { attacked: context.attacked }),
    ...(context.attacker === undefined ? {} : { attacker: context.attacker }),
    ...(context.lost === undefined ? {} : { lost: context.lost }),
    ...(context.roller === undefined ? {} : { roller: context.roller }),
    ...(context.slot === undefined ? {} : { slot: context.slot }),
  });
}

function queueChoice(
  game: GameState,
  seat: number,
  cardId: string,
  triggerIndex: number,
  effect: TriggerEffect,
  context: EventContext,
): GameState {
  const choice = effect.choice;
  if (choice === undefined) {
    return game;
  }
  return pushPending(game, {
    id: nextDecisionId(game, "choice"),
    seat,
    kind: "choice",
    payload: {
      event: effect.on,
      cardId,
      triggerIndex,
      source: context.attacker ?? seat,
      choice: choice.kind,
      options: choiceOptions(game, seat, choice.kind, context),
      ...(context.slot === undefined ? {} : { slot: context.slot }),
    },
    // A target choice still needs a non-deadlocking default; skipping is the
    // engine's safe fallback when the clock fires (ADR-0023, ADR-0026).
    responses: ["accept", "pass"],
    default: "pass",
  });
}

function choiceOptions(
  game: GameState,
  seat: number,
  kind: ChoiceKind,
  context: EventContext,
): string[] {
  switch (kind) {
    case "targetMonster":
      return game.monsters
        .filter((monster) => !monster.eliminated && monster.seat !== seat)
        .map((monster) => String(monster.seat));
    case "targetDie":
      return game.dice.map((_, index) => String(index));
    case "targetKeep":
    case "discardKeep":
      return [...monsterAt(game, seat).keeps];
    case "buyRevealed":
      return context.cardId === undefined ? [] : [context.cardId];
    case "peekDeck":
    case "payEnergy":
    case "confirm":
      return [];
  }
}

function queueExtraTurn(
  game: GameState,
  seat: number,
  payload: { readonly source: number; readonly dicePenalty: number; readonly cardId: string },
): GameState {
  return pushPending(game, {
    id: nextDecisionId(game, "extra"),
    seat,
    kind: "extraTurn",
    payload,
    responses: ["accept", "pass"],
    default: "pass",
  });
}

/** Offers the Mimic owner a Keep to copy (or move its token onto). */
function queueMimic(game: GameState, seat: number, pack: ContentPack, cost: number): GameState {
  const monster = monsterAt(game, seat);
  if (monster.eliminated || monster.energy < cost) {
    return game;
  }
  const options: string[] = [];
  for (const candidate of game.monsters) {
    if (candidate.eliminated || candidate.seat === seat) {
      continue;
    }
    for (const cardId of candidate.keeps) {
      const card = cardDefinition(pack, cardId);
      const isMimic = (card?.effects ?? []).some(
        (effect) => effect.type === "special" && effect.special === "mimic",
      );
      if (!isMimic && !options.includes(cardId)) {
        options.push(cardId);
      }
    }
  }
  if (options.length === 0) {
    return game;
  }
  return pushPending(game, {
    id: nextDecisionId(game, "mimic"),
    seat,
    kind: "mimic",
    payload: { source: seat, options, cost },
    responses: ["accept", "pass"],
    default: "pass",
  });
}

/** Mimic's start-of-turn offer costs 1 Energy and is skipped with none. */
function queueMimicChange(game: GameState, seat: number, pack: ContentPack): GameState {
  const monster = monsterAt(game, seat);
  if (monster.mimic === undefined || !hasMimicCard(pack, monster)) {
    return game;
  }
  return queueMimic(game, seat, pack, 1);
}

/**
 * Psychic Probe and friends may pause a roll before it resolves. Returns the
 * mutated Game (non-pause effects apply immediately) and only the newly queued
 * Decisions; the advanced `decisionSerial` must travel with them so the
 * resumed resolve cannot mint a colliding id (ADR-0023).
 */
interface OtherRollResult {
  readonly game: GameState;
  readonly decisions: readonly PendingDecision[];
}

function otherRollDecisions(game: GameState, pack: ContentPack): OtherRollResult {
  let scratch = game;
  const existing = game.pendingDecisions ?? [];
  for (const seat of triggerSeats(game, "otherRoll", game.turn.seat)) {
    const monster = game.monsters.find((candidate) => candidate.seat === seat);
    if (monster === undefined || monster.eliminated) {
      continue;
    }
    for (const { cardId, index, effect } of activeEffects(game, seat, pack)) {
      if (effect.type !== "trigger" || effect.on !== "otherRoll") {
        continue;
      }
      if (!conditionHolds(game, seat, effect.condition)) {
        continue;
      }
      if (effect.choice === undefined) {
        scratch = applyEffects(scratch, seat, effect.effects, pack, noRollRng, {
          mode: "trigger",
          source: game.turn.seat,
          cardId,
          triggerIndex: index,
          dice: game.dice,
          roller: game.turn.seat,
        });
        continue;
      }
      scratch = queueChoice(scratch, seat, cardId, index, effect, {
        dice: game.dice,
        attacker: game.turn.seat,
        roller: game.turn.seat,
      });
    }
  }
  return {
    game: scratch,
    decisions: (scratch.pendingDecisions ?? []).slice(existing.length),
  };
}

function pushPending(game: GameState, decision: PendingDecision): GameState {
  return {
    ...game,
    phase: "awaitingYield",
    pendingDecisions: [...(game.pendingDecisions ?? []), decision],
    decisionSerial: (game.decisionSerial ?? 0) + 1,
  };
}

function nextDecisionId(game: GameState, prefix: string): string {
  return `${prefix}-${game.turn.number}-${game.turn.seat}-${game.decisionSerial ?? 0}`;
}

/** Queues the continuation that restores the interrupted phase, if paused. */
function pauseWith(game: GameState, step: ResumeStep): GameState {
  if ((game.pendingDecisions ?? []).length === 0) {
    return game;
  }
  return { ...game, resume: [...(game.resume ?? []), step] };
}

/** Drains stored continuations once no pause is left (ADR-0026). */
function settle(game: GameState, pack: ContentPack, rng: Rng): GameState {
  let next = game;
  for (;;) {
    const yields = next.decisions ?? [];
    const pending = next.pendingDecisions ?? [];
    if (yields.length > 0 || pending.length > 0) {
      return { ...next, phase: "awaitingYield", prompt: projectPrompt(yields) };
    }
    const resume = next.resume ?? [];
    if (resume.length === 0) {
      return next;
    }
    const step = resume[0];
    next = { ...next, resume: resume.slice(1), prompt: null };
    if (step === undefined) {
      return next;
    }
    switch (step.kind) {
      case "resolveRoll":
        next = resolveRoll(next, pack, rng);
        break;
      case "awaitingRoll":
        if (next.result === null) {
          next = { ...next, phase: "awaitingRoll", prompt: null };
        }
        break;
      case "buying":
        if (next.result === null) {
          next = { ...next, phase: "buying", prompt: null };
        }
        break;
      case "advanceTurn":
        next = advanceTurn(next, pack, rng);
        break;
    }
  }
}

/** An accept with a missing or illegal target is illegal, not a quiet pass. */
function pendingAnswerIsValid(
  game: GameState,
  pending: PendingDecision,
  command: { readonly response: DecisionResponse; readonly answer?: DecisionAnswer },
): boolean {
  if (command.response !== "accept") {
    return true;
  }
  if (pending.kind === "choice") {
    return choiceAnswerIsValid(game, pending, command.answer);
  }
  if (pending.kind === "mimic") {
    const cardId = command.answer?.cardId;
    if (cardId === undefined || !pending.payload.options.includes(cardId)) {
      return false;
    }
    if (monsterAt(game, pending.seat).energy < pending.payload.cost) {
      return false;
    }
    return game.monsters.some((monster) => !monster.eliminated && monster.keeps.includes(cardId));
  }
  return true;
}

function applyPendingAnswer(
  game: GameState,
  pending: PendingDecision,
  command: {
    readonly seat?: number;
    readonly response: DecisionResponse;
    readonly answer?: DecisionAnswer;
  },
  pack: ContentPack,
  rng: Rng,
): GameState {
  if (command.response !== "accept") {
    return game;
  }
  switch (pending.kind) {
    case "choice":
      return applyChoiceAnswer(game, pending, command.answer, pack, rng);
    case "mimic":
      return applyMimicAnswer(game, pending, command.answer);
    case "extraTurn":
      return {
        ...game,
        extraTurns: [
          ...(game.extraTurns ?? []),
          { seat: pending.seat, dicePenalty: pending.payload.dicePenalty },
        ],
      };
    case "reaction":
      return game;
  }
}

function applyChoiceAnswer(
  game: GameState,
  pending: Extract<PendingDecision, { kind: "choice" }>,
  answer: DecisionAnswer | undefined,
  pack: ContentPack,
  rng: Rng,
): GameState {
  const seat = pending.seat;
  if (!choiceAnswerIsValid(game, pending, answer)) {
    return game;
  }
  const card = cardDefinition(pack, pending.payload.cardId);
  const effect = card?.effects[pending.payload.triggerIndex];
  if (effect === undefined || effect.type !== "trigger") {
    return game;
  }
  return applyEffects(game, seat, effect.effects, pack, rng, {
    mode: "trigger",
    source: pending.payload.source,
    cardId: pending.payload.cardId,
    triggerIndex: pending.payload.triggerIndex,
    dice: game.dice,
    ...(answer === undefined ? {} : { answer }),
    ...(pending.payload.slot === undefined ? {} : { slot: pending.payload.slot }),
  });
}

function choiceAnswerIsValid(
  game: GameState,
  pending: Extract<PendingDecision, { kind: "choice" }>,
  answer: DecisionAnswer | undefined,
): boolean {
  const options = pending.payload.options;
  switch (pending.payload.choice) {
    case "targetMonster":
      return answer?.seat !== undefined && options.includes(String(answer.seat));
    case "targetDie":
      return (
        answer?.dieIndex !== undefined &&
        Number.isInteger(answer.dieIndex) &&
        answer.dieIndex >= 0 &&
        answer.dieIndex < game.dice.length
      );
    case "buyRevealed":
      return answer?.cardId === undefined || options.includes(answer.cardId);
    case "targetKeep":
    case "discardKeep":
      return (
        answer?.cardIds === undefined || answer.cardIds.every((cardId) => options.includes(cardId))
      );
    case "peekDeck":
    case "payEnergy":
    case "confirm":
      return true;
  }
}

function applyMimicAnswer(
  game: GameState,
  pending: Extract<PendingDecision, { kind: "mimic" }>,
  answer: DecisionAnswer | undefined,
): GameState {
  const cardId = answer?.cardId;
  if (cardId === undefined || !pending.payload.options.includes(cardId)) {
    return game;
  }
  const owner = game.monsters.find(
    (monster) => !monster.eliminated && monster.keeps.includes(cardId),
  );
  if (owner === undefined) {
    return game;
  }
  const cost = pending.payload.cost;
  const monster = monsterAt(game, pending.seat);
  if (monster.energy < cost) {
    return game;
  }
  return updateMonster({ ...game }, pending.seat, (current) => ({
    ...current,
    energy: current.energy - cost,
    mimic: { cardId, seat: owner.seat },
  }));
}

/* ------------------------------------------------------------------ *
 * Effects (ADR-0016 `CardEffect`)
 * ------------------------------------------------------------------ */

interface EffectContext {
  readonly mode: "purchase" | "trigger" | "activation" | "passive";
  /** The Seat responsible for the effect. */
  readonly source: number;
  readonly cardId?: string;
  readonly triggerIndex?: number;
  readonly dice?: readonly Face[];
  readonly attacked?: readonly number[];
  readonly attacker?: number;
  readonly lost?: number;
  readonly roller?: number;
  readonly slot?: number;
  readonly answer?: DecisionAnswer;
}

/** Resolves a card's typed effects once, in printed order. */
function applyEffects(
  game: GameState,
  seat: number,
  effects: readonly CardEffect[],
  pack: ContentPack,
  rng: Rng,
  context: EffectContext,
): GameState {
  let next = game;
  for (const effect of effects) {
    if (next.result !== null) {
      return next;
    }
    next = applyEffect(next, seat, effect, pack, rng, context);
  }
  return next;
}

function applyEffect(
  game: GameState,
  seat: number,
  effect: CardEffect,
  pack: ContentPack,
  rng: Rng,
  context: EffectContext,
): GameState {
  switch (effect.type) {
    case "gainVp":
      return updateMonster(game, seat, (monster) => ({
        ...monster,
        vp: monster.vp + effect.amount,
      }));
    case "heal":
      return updateMonster(game, seat, (monster) =>
        monster.eliminated
          ? monster
          : {
              ...monster,
              life: Math.min(
                monster.maxLife,
                monster.life + effect.amount + passiveAmount(game, seat, pack, "healBonus"),
              ),
            },
      );
    case "gainEnergy":
      // A trigger's own Energy gain never re-triggers Friend of Children.
      return gainEnergy(game, seat, effect.amount, pack, rng, context.mode !== "trigger");
    case "maxLife":
      return updateMonster(game, seat, (monster) => ({
        ...monster,
        maxLife: monster.maxLife + effect.amount,
      }));
    case "damageSelf":
      return damageMonster(game, seat, effect.amount, pack, rng, seat).game;
    case "damageAllOthers": {
      let next = game;
      const targets = next.monsters
        .filter((monster) => !monster.eliminated && monster.seat !== seat)
        .map((monster) => monster.seat);
      for (const target of targets) {
        next = damageMonster(next, target, effect.amount, pack, rng, seat).game;
      }
      return next;
    }
    case "othersLoseVp":
      return {
        ...game,
        monsters: game.monsters.map((monster) =>
          monster.seat === seat || monster.eliminated
            ? monster
            : { ...monster, vp: Math.max(0, monster.vp - effect.amount) },
        ),
      };
    case "othersLoseHalfEnergy":
      return {
        ...game,
        monsters: game.monsters.map((monster) =>
          monster.seat === seat || monster.eliminated
            ? monster
            : { ...monster, energy: monster.energy - Math.floor(monster.energy / 2) },
        ),
      };
    case "diceCount":
    case "costDelta":
    case "damageReduction":
    case "attacksHitAll":
    case "damageBonus":
    case "healBonus":
    case "noYieldDamage":
    case "rerollFaces":
    case "energyBank":
      // Passive Keep effects are read from the Monster's keeps when needed.
      return game;
    case "rerolls":
      // Passive rerolls are read from keeps; an activation adds this turn.
      return context.mode === "activation"
        ? { ...game, extraRerolls: (game.extraRerolls ?? 0) + effect.amount }
        : game;
    // Death from Above: every other Tokyo occupant leaves, then enter last.
    case "forceYield":
      return forceYieldTokyo(game, seat);
    case "takeTokyo":
      return enterTokyo(game, seat);
    case "trigger":
    case "activated":
      // Data only; triggers fire from their event, activations from `activate`.
      return game;
    case "token":
      return applyTokenEffect(game, seat, effect, context);
    case "special":
      return applySpecialEffect(game, seat, effect, pack);
    case "damageAttackable": {
      let next = game;
      const owner = monsterAt(next, seat);
      const targets = next.monsters.filter(
        (monster) =>
          !monster.eliminated &&
          monster.seat !== seat &&
          isOtherSideOfTokyo(owner.place, monster.place),
      );
      for (const target of targets) {
        next = damageMonster(next, target.seat, effect.amount, pack, rng, seat).game;
      }
      return next;
    }
    case "damageNeighbours": {
      // "When you deal damage": an Attack that wounded nobody splashes nobody.
      if ((context.attacked ?? []).length === 0) {
        return game;
      }
      let next = game;
      for (const target of neighbours(next, seat)) {
        next = damageMonster(next, target, effect.amount, pack, rng, seat).game;
      }
      return next;
    }
    case "damageAttacker": {
      const attacker = context.attacker;
      if (attacker === undefined || attacker === seat) {
        return game;
      }
      return damageMonster(game, attacker, effect.amount, pack, rng, seat).game;
    }
    case "damageRollHearts":
      // Resolved before Life is lost, inside `camouflageDealt`.
      return game;
    case "preventDamage":
      return effect.scope === "turn"
        ? { ...game, shields: [...new Set([...(game.shields ?? []), seat])] }
        : game;
    case "changeDie":
      return changeDie(game, effect.anyResult, effect.to, context.answer);
    case "rerollOtherDie": {
      const index = context.answer?.dieIndex;
      if (index === undefined || game.dice[index] === undefined) {
        return game;
      }
      const face = rollFace(rng);
      const dice = [...game.dice];
      dice[index] = face;
      const rolled = { ...game, dice };
      // Psychic Probe: a reroll that lands on the named face discards the card
      // that supplied the ability (ADR-0026).
      if (
        effect.discardOn !== undefined &&
        face === effect.discardOn &&
        context.cardId !== undefined
      ) {
        return discardSourceCard(rolled, seat, context.cardId, pack);
      }
      return rolled;
    }
    case "peekDeck": {
      const cardId = game.deck[0];
      return cardId === undefined ? game : { ...game, peeked: { seat, cardId } };
    }
    case "refundKeep": {
      const wanted = context.answer?.cardIds ?? [];
      let next = game;
      let energy = 0;
      const discarded: string[] = [];
      for (const cardId of wanted) {
        const card = cardDefinition(pack, cardId);
        if (card === undefined || card.kind !== "keep") {
          continue;
        }
        const monster = monsterAt(next, seat);
        if (!monster.keeps.includes(cardId)) {
          continue;
        }
        const wasMimic = (card.effects ?? []).some(
          (nested) => nested.type === "special" && nested.special === "mimic",
        );
        next = updateMonster(next, seat, (current) => ({
          ...current,
          keeps: current.keeps.filter((id) => id !== cardId),
          ...(wasMimic ? { mimic: undefined } : {}),
        }));
        energy += card.cost;
        discarded.push(cardId);
      }
      if (discarded.length === 0) {
        return game;
      }
      next = updateMonster(next, seat, (monster) => ({
        ...monster,
        energy: monster.energy + energy,
      }));
      return { ...next, discard: [...next.discard, ...discarded] };
    }
    case "healOther":
      return healOther(game, seat, effect.energyPerLife, context.answer);
    case "gainVpPerEnergy": {
      const energy = monsterAt(game, seat).energy;
      const gain = Math.floor(energy / effect.per) * effect.amount;
      return gain <= 0
        ? game
        : updateMonster(game, seat, (monster) => ({ ...monster, vp: monster.vp + gain }));
    }
    case "buyRevealed":
      return buyRevealed(game, seat, pack, rng, context);
  }
}

function applyTokenEffect(
  game: GameState,
  seat: number,
  effect: Extract<CardEffect, { type: "token" }>,
  context: EffectContext,
): GameState {
  if (effect.token === "mimic") {
    // Mimic is a named special, not a counter (ADR-0024).
    return game;
  }
  const targets = effect.target === "self" ? [seat] : (context.attacked ?? []);
  let next = game;
  for (const target of targets) {
    if (target === seat && effect.target === "attacked") {
      continue;
    }
    next = addTokens(next, target, effect.token, effect.amount);
  }
  return next;
}

function applySpecialEffect(
  game: GameState,
  seat: number,
  effect: Extract<CardEffect, { type: "special" }>,
  pack: ContentPack,
): GameState {
  switch (effect.special) {
    case "extraTurn":
      // Purchased Frenzy takes the extra turn; triggered Freeze Time asks first
      // (handled in `applyTrigger`).
      return {
        ...game,
        extraTurns: [
          ...(game.extraTurns ?? []),
          {
            seat,
            dicePenalty: (game.turn.dicePenalty ?? 0) + (effect.dicePenalty ?? 0),
          },
        ],
      };
    case "mimic":
      return queueMimic(game, seat, pack, 0);
    case "itHasAChild":
    case "parasiticTentacles":
      // Passive: read at death and by the `activate` Command respectively.
      return game;
  }
}

function addTokens(
  game: GameState,
  seat: number,
  kind: Exclude<TokenKind, "mimic">,
  amount: number,
): GameState {
  if (amount <= 0) {
    return game;
  }
  return updateMonster(game, seat, (monster) => {
    const tokens = monster.tokens ?? NO_TOKENS;
    return { ...monster, tokens: { ...tokens, [kind]: tokens[kind] + amount } };
  });
}

/** In Tokyo, hearts remove Poison then Shrink instead of healing anything. */
function spendHeartsOnTokens(monster: MonsterState, hearts: number): MonsterState {
  const tokens = monster.tokens;
  if (tokens === undefined) {
    return monster;
  }
  let left = hearts;
  const poison = Math.max(0, tokens.poison - left);
  left -= Math.min(tokens.poison, left);
  const shrink = Math.max(0, tokens.shrink - left);
  return { ...monster, tokens: { ...tokens, poison, shrink } };
}

function spendSmoke(game: GameState, seat: number, pack: ContentPack): GameState | null {
  const monster = monsterAt(game, seat);
  const smoke = monster.tokens?.smoke ?? 0;
  if (smoke <= 0) {
    return null;
  }
  const remaining = smoke - 1;
  let next = updateMonster(game, seat, (current) => ({
    ...current,
    tokens: { ...(current.tokens ?? NO_TOKENS), smoke: remaining },
  }));
  if (remaining === 0) {
    // The last charge is spent: discard the Keep that supplied the charges.
    const source = monster.keeps.find((cardId) => hasSmokeEffect(cardDefinition(pack, cardId)));
    if (source !== undefined) {
      next = updateMonster(next, seat, (current) => ({
        ...current,
        keeps: current.keeps.filter((cardId) => cardId !== source),
      }));
      next = { ...next, discard: [...next.discard, source] };
    }
  }
  return next;
}

function hasSmokeEffect(card: CardDefinition | undefined): boolean {
  return (
    card?.effects.some(
      (effect) => effect.type === "token" && effect.token === "smoke" && effect.target === "self",
    ) ?? false
  );
}

function cardDefinition(pack: ContentPack, cardId: string): CardDefinition | undefined {
  return pack.cards.find((card) => card.id === cardId);
}

function keptEffects(game: GameState, seat: number, pack: ContentPack): CardEffect[] {
  return activeEffects(game, seat, pack).map((source) => source.effect);
}

type AmountEffectType = "diceCount" | "rerolls" | "costDelta" | "damageReduction" | "healBonus";

function passiveAmount(
  game: GameState,
  seat: number,
  pack: ContentPack,
  wanted: AmountEffectType,
): number {
  let total = 0;
  for (const effect of keptEffects(game, seat, pack)) {
    if (effect.type === wanted) {
      total += effectAmount(effect);
    }
  }
  return total;
}

function effectAmount(effect: CardEffect): number {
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
    case "costDelta":
    case "damageReduction":
    case "healBonus":
      return effect.amount;
    case "othersLoseHalfEnergy":
    case "attacksHitAll":
      return 0;
    case "trigger":
    case "activated":
    case "token":
    case "special":
    case "damageBonus":
    case "noYieldDamage":
    case "damageAttackable":
    case "damageNeighbours":
    case "damageAttacker":
    case "damageRollHearts":
    case "preventDamage":
    case "changeDie":
    case "rerollFaces":
    case "rerollOtherDie":
    case "peekDeck":
    case "refundKeep":
    case "takeTokyo":
    case "forceYield":
    case "energyBank":
    case "healOther":
    case "gainVpPerEnergy":
    case "buyRevealed":
      return 0;
  }
}

function hasKeptEffect(
  game: GameState,
  seat: number,
  pack: ContentPack,
  wanted: "attacksHitAll" | "noYieldDamage",
): boolean {
  return keptEffects(game, seat, pack).some((effect) => effect.type === wanted);
}

/* ------------------------------------------------------------------ *
 * Energy, activation, purchases, and turns
 * ------------------------------------------------------------------ */

/**
 * Adds Energy and, when `fire` is true, fires one `energyGain` event. A
 * triggered gain passes `fire: false` so Friend of Children cannot loop.
 */
function gainEnergy(
  game: GameState,
  seat: number,
  amount: number,
  pack: ContentPack,
  rng: Rng,
  fire: boolean,
): GameState {
  if (amount <= 0) {
    return game;
  }
  let next = updateMonster(game, seat, (monster) => ({
    ...monster,
    energy: monster.energy + amount,
  }));
  if (fire) {
    next = fireTriggerEvent(next, pack, rng, "energyGain", seat, {});
  }
  return next;
}

function activate(
  game: GameState,
  command: {
    readonly type: "activate";
    readonly seat?: number;
    readonly cardId: string;
    readonly targetSeat?: number;
    readonly dieIndex?: number;
    readonly face?: Face;
    readonly amount?: number;
    readonly keepCardId?: string;
    readonly buy?: boolean;
  },
  pack: ContentPack,
  rng: Rng,
): GameState {
  if (
    game.result !== null ||
    game.phase === "ended" ||
    (game.pendingDecisions ?? []).length > 0 ||
    (game.decisions ?? []).length > 0 ||
    !actsAs(command, game.turn.seat)
  ) {
    return game;
  }
  const seat = game.turn.seat;
  const monster = monsterAt(game, seat);
  if (monster.eliminated) {
    return game;
  }
  const owned = monster.keeps.includes(command.cardId);
  const mimicked = hasMimicCard(pack, monster) && isLiveMimic(game, monster, command.cardId);
  if (!owned && !mimicked) {
    return game;
  }
  const definition = cardDefinition(pack, command.cardId);
  if (definition === undefined) {
    return game;
  }

  // Parasitic Tentacles has no activated block: the card is a standing license
  // to buy another Monster's Keep (ADR-0026).
  const parasitic = definition.effects.some(
    (effect) => effect.type === "special" && effect.special === "parasiticTentacles",
  );
  if (parasitic) {
    return activateParasitic(game, seat, command, pack, rng);
  }

  const activated = definition.effects.find(
    (effect): effect is Extract<CardEffect, { type: "activated" }> => effect.type === "activated",
  );
  if (activated === undefined) {
    return game;
  }
  if (activated.timing === "buying" && game.phase !== "buying") {
    return game;
  }
  if (activated.oncePerTurn === true && (game.usedThisTurn ?? []).includes(command.cardId)) {
    return game;
  }
  const cost = activated.cost?.energy ?? 0;
  if (monster.energy < cost) {
    return game;
  }
  if (!activationHasChoice(game, seat, activated.choice?.kind, command)) {
    return game;
  }
  // Healing Ray collects the target and the amount together (ADR-0025). A
  // target-only activation would otherwise reach `healOther` with no amount and
  // silently do nothing, so treating it as illegal is the honest answer.
  const needsAmount = activated.effects.some((effect) => effect.type === "healOther");
  if (
    needsAmount &&
    (command.amount === undefined || !Number.isInteger(command.amount) || command.amount <= 0)
  ) {
    return game;
  }
  const needsFace = activated.effects.some(
    (effect) => effect.type === "changeDie" && effect.anyResult,
  );
  if (needsFace && (command.face === undefined || !isFace(command.face))) {
    return game;
  }

  const phaseBefore = game.phase;
  let next = updateMonster(game, seat, (current) => ({
    ...current,
    energy: current.energy - cost,
  }));
  next = {
    ...next,
    usedThisTurn: [...new Set([...(next.usedThisTurn ?? []), command.cardId])],
  };
  next = applyEffects(next, seat, activated.effects, pack, rng, {
    mode: "activation",
    source: seat,
    cardId: command.cardId,
    answer: {
      ...(command.targetSeat === undefined ? {} : { seat: command.targetSeat }),
      ...(command.dieIndex === undefined ? {} : { dieIndex: command.dieIndex }),
      ...(command.face === undefined ? {} : { face: command.face }),
      ...(command.amount === undefined ? {} : { amount: command.amount }),
      ...(command.buy === undefined ? {} : { buy: command.buy }),
    },
  });

  if (activated.discardWhenUsed === true) {
    // The physical card leaves play. A Mimic copy has no card of its own, so the
    // Mimic card is the duplicate that is discarded (ADR-0026).
    next = discardSourceCard(next, seat, command.cardId, pack);
  }
  const lastStanding = finishIfLastStanding(next);
  if (lastStanding !== null) {
    return lastStanding;
  }
  return settle(
    pauseWith(next, { kind: phaseBefore === "buying" ? "buying" : "awaitingRoll" }),
    pack,
    rng,
  );
}

function activationHasChoice(
  game: GameState,
  seat: number,
  kind: ChoiceKind | undefined,
  command: {
    readonly targetSeat?: number;
    readonly dieIndex?: number;
    readonly face?: Face;
    readonly amount?: number;
  },
): boolean {
  switch (kind) {
    case undefined:
      return true;
    case "targetDie":
      return (
        command.dieIndex !== undefined &&
        Number.isInteger(command.dieIndex) &&
        command.dieIndex >= 0 &&
        command.dieIndex < game.dice.length
      );
    case "targetMonster":
      return (
        command.targetSeat !== undefined &&
        command.targetSeat !== seat &&
        game.monsters.some((monster) => monster.seat === command.targetSeat && !monster.eliminated)
      );
    case "peekDeck":
    case "buyRevealed":
    case "payEnergy":
    case "confirm":
    case "targetKeep":
    case "discardKeep":
      return true;
  }
}

function activateParasitic(
  game: GameState,
  seat: number,
  command: {
    readonly targetSeat?: number;
    readonly keepCardId?: string;
  },
  pack: ContentPack,
  rng: Rng,
): GameState {
  const targetSeat = command.targetSeat;
  const keepCardId = command.keepCardId;
  if (targetSeat === undefined || keepCardId === undefined || targetSeat === seat) {
    return game;
  }
  const owner = game.monsters.find((monster) => monster.seat === targetSeat);
  if (
    owner === undefined ||
    owner.eliminated ||
    !owner.keeps.includes(keepCardId) ||
    cardDefinition(pack, keepCardId) === undefined
  ) {
    return game;
  }
  const cost = cardDefinition(pack, keepCardId)?.cost;
  if (cost === undefined || monsterAt(game, seat).energy < cost) {
    return game;
  }
  let next = updateMonster(game, seat, (monster) => ({
    ...monster,
    energy: monster.energy - cost,
  }));
  next = updateMonster(next, targetSeat, (monster) => ({
    ...monster,
    energy: monster.energy + cost,
    keeps: monster.keeps.filter((cardId) => cardId !== keepCardId),
    ...(monster.energyBank?.cardId === keepCardId ? { energyBank: undefined } : {}),
    ...(keepCardId !== undefined && isMimicCard(pack, keepCardId) ? { mimic: undefined } : {}),
  }));
  next = updateMonster(next, seat, (monster) => ({
    ...monster,
    keeps: [...monster.keeps, keepCardId],
  }));
  next = applyEffects(next, seat, cardDefinition(pack, keepCardId)?.effects ?? [], pack, rng, {
    mode: "purchase",
    source: seat,
    cardId: keepCardId,
  });
  next = fireTriggerEvent(next, pack, rng, "buy", seat, { cardId: keepCardId });
  return settle(pauseWith(next, { kind: "buying" }), pack, rng);
}

function changeDie(
  game: GameState,
  anyResult: boolean,
  to: Face | undefined,
  answer: DecisionAnswer | undefined,
): GameState {
  const index = answer?.dieIndex;
  if (index === undefined || game.dice[index] === undefined) {
    return game;
  }
  const face = anyResult ? answer?.face : to;
  if (face === undefined) {
    return game;
  }
  const dice = [...game.dice];
  dice[index] = face;
  return { ...game, dice };
}

function healOther(
  game: GameState,
  seat: number,
  energyPerLife: number,
  answer: DecisionAnswer | undefined,
): GameState {
  const targetSeat = answer?.seat;
  const wanted = answer?.amount ?? 0;
  if (targetSeat === undefined || targetSeat === seat || !Number.isInteger(wanted) || wanted <= 0) {
    return game;
  }
  const target = game.monsters.find(
    (monster) => monster.seat === targetSeat && !monster.eliminated,
  );
  if (target === undefined) {
    return game;
  }
  const healed = Math.min(wanted, target.maxLife - target.life);
  if (healed <= 0) {
    return game;
  }
  const payment = Math.min(target.energy, healed * energyPerLife);
  let next = updateMonster(game, targetSeat, (monster) => ({
    ...monster,
    life: monster.life + healed,
    energy: monster.energy - payment,
  }));
  next = updateMonster(next, seat, (monster) => ({
    ...monster,
    energy: monster.energy + payment,
  }));
  return next;
}

/* ------------------------------------------------------------------ *
 * Purchases and reveals
 * ------------------------------------------------------------------ */

/** Pays for a card and applies its Keep or Discard effects once. */
function completePurchase(
  game: GameState,
  seat: number,
  cardId: string,
  cost: number,
  load: number,
  pack: ContentPack,
  rng: Rng,
): GameState {
  const definition = cardDefinition(pack, cardId);
  if (definition === undefined) {
    return game;
  }
  const bank = definition.effects.find((effect) => effect.type === "energyBank");
  let next = updateMonster(game, seat, (monster) => ({
    ...monster,
    energy: monster.energy - cost - load,
  }));
  if (definition.kind === "keep") {
    next = updateMonster(next, seat, (monster) => ({
      ...monster,
      keeps: [...monster.keeps, cardId],
      ...(bank === undefined
        ? {}
        : { energyBank: { cardId, energy: load * 2, perTurn: bank.perTurn } }),
    }));
  }
  next = applyEffects(next, seat, definition.effects, pack, rng, {
    mode: "purchase",
    source: seat,
    cardId,
  });
  if (definition.kind === "discard") {
    next = { ...next, discard: [...next.discard, cardId] };
  }
  return fireTriggerEvent(next, pack, rng, "buy", seat, { cardId });
}

/** Opportunist: buys the card just revealed into a Shop slot. */
function buyRevealed(
  game: GameState,
  seat: number,
  pack: ContentPack,
  rng: Rng,
  context: EffectContext,
): GameState {
  let cardId = context.answer?.cardId;
  if (cardId === undefined && context.slot !== undefined) {
    cardId = game.shop[context.slot] ?? undefined;
  }
  if (cardId === undefined && context.mode === "activation") {
    cardId = game.deck[0];
  }
  if (cardId === undefined) {
    return game;
  }
  // Made in a Lab peeks by default and only buys when asked; Opportunist's
  // triggered accept is itself the decision to buy (ADR-0026).
  const shouldBuy =
    context.mode === "activation" ? context.answer?.buy === true : context.answer?.buy !== false;
  if (!shouldBuy) {
    return game;
  }
  const definition = cardDefinition(pack, cardId);
  if (definition === undefined) {
    return game;
  }
  const cost = effectiveCardCost(game, seat, cardId, pack);
  if (cost === null || monsterAt(game, seat).energy < cost) {
    return game;
  }
  let next = completePurchase(game, seat, cardId, cost, 0, pack, rng);
  if (context.slot !== undefined && next.shop[context.slot] === cardId) {
    next = refillShopSlot(next, context.slot);
    next = fireReveal(next, pack, rng, next.shop[context.slot] ?? null, context.slot);
  } else if (next.deck[0] === cardId) {
    next = { ...next, deck: next.deck.slice(1) };
  }
  next = applyBayClosure(next);
  return finishIfLastStanding(next) ?? next;
}

/** Fires `reveal` for a card that just appeared in a Shop slot. */
function fireReveal(
  game: GameState,
  pack: ContentPack,
  rng: Rng,
  cardId: string | null,
  slot: number,
): GameState {
  if (cardId === null || game.result !== null) {
    return game;
  }
  let next = game;
  for (const seat of triggerSeats(next, "reveal", next.turn.seat)) {
    const monster = next.monsters.find((candidate) => candidate.seat === seat);
    if (monster === undefined || monster.eliminated) {
      continue;
    }
    for (const { cardId: sourceCard, index, effect } of activeEffects(next, seat, pack)) {
      if (effect.type !== "trigger" || effect.on !== "reveal") {
        continue;
      }
      if (!conditionHolds(next, seat, effect.condition)) {
        continue;
      }
      if (effect.choice !== undefined) {
        next = queueChoice(next, seat, sourceCard, index, effect, { cardId, slot });
      } else {
        next = applyEffects(next, seat, effect.effects, pack, rng, {
          mode: "trigger",
          source: seat,
          cardId,
          slot,
        });
      }
    }
  }
  return next;
}

/* ------------------------------------------------------------------ *
 * Movement and results
 * ------------------------------------------------------------------ */

/** Every other Monster in Tokyo leaves without a Wound or a Decision. */
function forceYieldTokyo(game: GameState, seat: number): GameState {
  let next = game;
  for (const monster of next.monsters) {
    if (
      monster.seat !== seat &&
      !monster.eliminated &&
      (monster.place === "city" || monster.place === "bay")
    ) {
      next = updateMonster(next, monster.seat, (current) => ({ ...current, place: "outside" }));
    }
  }
  return next;
}

/** The number of dice this Monster throws, after Extra Head, Shrink, Freeze Time. */
export function diceCount(game: GameState, seat: number, pack: ContentPack): number {
  const base = BASE_DICE + passiveAmount(game, seat, pack, "diceCount");
  const shrink = monsterAt(game, seat).tokens?.shrink ?? 0;
  const penalty = game.turn.seat === seat ? (game.turn.dicePenalty ?? 0) : 0;
  return Math.max(MIN_DICE, Math.min(MAX_DICE, base - shrink - penalty));
}

/** Three throws, plus Giant Brain and any Energy Drink bought this turn. */
export function throwsPerTurn(game: GameState, seat: number, pack: ContentPack): number {
  const extra = game.turn.seat === seat ? (game.extraRerolls ?? 0) : 0;
  return THROWS_PER_TURN + passiveAmount(game, seat, pack, "rerolls") + extra;
}

/** The response the server applies when a Decision's clock fires. */
export function defaultResponse(decision: PendingDecision): DecisionResponse {
  return decision.default;
}

/**
 * Removes the card that supplied a one-shot effect. An owned card goes to the
 * discard pile; a Mimic copy discards the Mimic card itself, because the Mimic
 * "counts as a duplicate of that card as if it had just been bought" and the
 * duplicate is the physical card in play (ADR-0026).
 */
function discardSourceCard(
  game: GameState,
  seat: number,
  cardId: string,
  pack: ContentPack,
): GameState {
  const monster = monsterAt(game, seat);
  if (monster.keeps.includes(cardId)) {
    const cleared = updateMonster(game, seat, (current) => ({
      ...current,
      keeps: current.keeps.filter((id) => id !== cardId),
      ...(isMimicCard(pack, cardId) ? { mimic: undefined } : {}),
      ...(current.energyBank?.cardId === cardId ? { energyBank: undefined } : {}),
    }));
    return { ...cleared, discard: [...cleared.discard, cardId] };
  }
  if (!isLiveMimic(game, monster, cardId)) {
    return game;
  }
  const mimicCard = monster.keeps.find((id) => isMimicCard(pack, id));
  if (mimicCard === undefined) {
    return game;
  }
  const cleared = updateMonster(game, seat, (current) => ({
    ...current,
    keeps: current.keeps.filter((id) => id !== mimicCard),
    mimic: undefined,
  }));
  return { ...cleared, discard: [...cleared.discard, mimicCard] };
}

function discardKeeps(game: GameState, seat: number): GameState {
  const monster = monsterAt(game, seat);
  if (monster.keeps.length === 0) {
    return game;
  }
  const cleared = updateMonster(game, seat, (current) => ({
    ...current,
    keeps: [],
    energyBank: undefined,
    mimic: undefined,
  }));
  return { ...cleared, discard: [...cleared.discard, ...monster.keeps] };
}

/** City and Bay are both Tokyo: they share one side of the boundary. */
function isOtherSideOfTokyo(roller: Place, target: Place): boolean {
  if (roller === "outside") {
    return target === "city" || target === "bay";
  }
  return target === "outside";
}

function livingCount(game: GameState): number {
  return game.monsters.filter((monster) => !monster.eliminated).length;
}

/** Bay exists only while 5–6 Monsters remain (ADR-0025). */
function bayIsOpen(game: GameState): boolean {
  return livingCount(game) >= 5;
}

/**
 * ADR-0025: with 4 or fewer Monsters left the Bay is gone. A displaced occupant
 * moves to a free City, otherwise Outside. The move is not an Attack: it grants
 * no entry reward and offers no Decision. Applies at the elimination itself,
 * even when the eliminated Monster was not taking its Turn.
 */
function applyBayClosure(game: GameState): GameState {
  if (bayIsOpen(game)) {
    return game;
  }
  const occupant = game.monsters.find((monster) => !monster.eliminated && monster.place === "bay");
  if (occupant === undefined) {
    return game;
  }
  const cityTaken = game.monsters.some(
    (monster) => !monster.eliminated && monster.place === "city",
  );
  return updateMonster(game, occupant.seat, (monster) => ({
    ...monster,
    place: cityTaken ? "outside" : "city",
  }));
}

function clockwiseFrom(game: GameState, seat: number): MonsterState[] {
  const ordered = [...game.monsters].sort((left, right) => left.seat - right.seat);
  const index = ordered.findIndex((monster) => monster.seat === seat);
  if (index < 0) {
    return ordered;
  }
  return [...ordered.slice(index + 1), ...ordered.slice(0, index + 1)];
}

/** Clockwise starting with `seat` itself, for trigger listener order. */
function seatOrderFrom(game: GameState, seat: number): MonsterState[] {
  const ordered = [...game.monsters].sort((left, right) => left.seat - right.seat);
  const index = ordered.findIndex((monster) => monster.seat === seat);
  if (index < 0) {
    return ordered;
  }
  return [...ordered.slice(index), ...ordered.slice(0, index)];
}

/** Left and right neighbours; a Duel has one opponent, damaged once. */
function neighbours(game: GameState, seat: number): number[] {
  const living = seatOrderFrom(game, seat).filter((monster) => !monster.eliminated);
  const others = living.filter((monster) => monster.seat !== seat).map((monster) => monster.seat);
  if (others.length <= 1) {
    return others;
  }
  const first = others[0];
  const last = others[others.length - 1];
  if (first === undefined || last === undefined || first === last) {
    return others;
  }
  return [first, last];
}

function markDamageDealt(game: GameState, seat: number): GameState {
  if ((game.damageDealt ?? []).includes(seat)) {
    return game;
  }
  return { ...game, damageDealt: [...(game.damageDealt ?? []), seat] };
}

/** Moves an Outside Monster into Tokyo and grants the entry reward. */
function grantEntry(game: GameState, seat: number, place: Place): GameState {
  const duel = game.monsters.length === 2;
  return updateMonster(game, seat, (current) => ({
    ...current,
    place,
    vp: current.vp + (duel ? 0 : 1),
    energy: current.energy + (duel ? 1 : 0),
  }));
}

/** Entry is only through an Attack, and only the attacker enters. */
function enterTokyo(game: GameState, seat: number): GameState {
  const monster = monsterAt(game, seat);
  if (monster.place !== "outside" || monster.eliminated) {
    return game;
  }
  const cityTaken = game.monsters.some(
    (candidate) => !candidate.eliminated && candidate.place === "city",
  );
  const bayTaken = game.monsters.some(
    (candidate) => !candidate.eliminated && candidate.place === "bay",
  );
  // City first, then Bay; Bay only exists while 5–6 Monsters remain.
  const place: Place | null = !cityTaken ? "city" : bayIsOpen(game) && !bayTaken ? "bay" : null;
  if (place === null) {
    return game;
  }
  return grantEntry(game, seat, place);
}

function finishIfLastStanding(game: GameState): GameState | null {
  const alive = game.monsters.filter((monster) => !monster.eliminated);
  if (alive.length > 1) {
    return null;
  }
  return crown(game, alive[0]?.seat ?? null);
}

function crown(game: GameState, winnerSeat: number | null): GameState {
  return {
    ...game,
    phase: "ended",
    prompt: null,
    decisions: [],
    pendingDecisions: [],
    resume: [],
    extraTurns: [],
    shields: [],
    yieldLeaves: [],
    yieldVacated: [],
    result: { winnerSeat, standings: standings(game, winnerSeat) },
  };
}

/**
 * Finishing order: the winner, then surviving non-winners by Victory Points
 * (ties by Seat), then eliminated Monsters with the last eliminated first.
 */
function standings(game: GameState, winner: number | null): Standing[] {
  const eliminatedOrder = new Map(game.eliminations.map((seat, index) => [seat, index] as const));
  const rank = (seat: number): number => eliminatedOrder.get(seat) ?? -1;

  const ordered = [...game.monsters].sort((left, right) => {
    if (left.seat === winner) return -1;
    if (right.seat === winner) return 1;
    if (left.eliminated !== right.eliminated) {
      return left.eliminated ? 1 : -1;
    }
    if (left.eliminated) {
      return rank(right.seat) - rank(left.seat);
    }
    return right.vp - left.vp || left.seat - right.seat;
  });

  return ordered.map((monster) => ({
    seat: monster.seat,
    monsterId: monster.monsterId,
    vp: monster.vp,
    life: monster.life,
    eliminated: monster.eliminated,
  }));
}

function updateMonster(
  game: GameState,
  seat: number,
  update: (monster: MonsterState) => MonsterState,
): GameState {
  return {
    ...game,
    monsters: game.monsters.map((monster) => (monster.seat === seat ? update(monster) : monster)),
  };
}

function monsterAt(game: GameState, seat: number): MonsterState {
  const found = game.monsters.find((monster) => monster.seat === seat);
  if (found === undefined) {
    throw new Error(`no Monster at seat ${seat}`);
  }
  return found;
}

function fillShop(deck: readonly string[]): { shop: (string | null)[]; deck: string[] } {
  const shop: (string | null)[] = [];
  for (let slot = 0; slot < SHOP_SLOTS; slot += 1) {
    shop.push(deck[slot] ?? null);
  }
  return { shop, deck: deck.slice(SHOP_SLOTS) };
}

/** Replaces one bought slot from the top of the deck; no reshuffle, null if empty. */
function refillShopSlot(game: GameState, slot: number): GameState {
  const [head, ...rest] = game.deck;
  const shop = [...game.shop];
  shop[slot] = head ?? null;
  return { ...game, shop, deck: head === undefined ? game.deck : rest };
}

/** The Energy a Monster would pay for a Shop card, after Alien Metabolism. */
export function effectiveCardCost(
  game: GameState,
  seat: number,
  cardId: string,
  pack: ContentPack,
): number | null {
  const card = cardDefinition(pack, cardId);
  if (card === undefined) {
    return null;
  }
  return Math.max(0, card.cost + passiveAmount(game, seat, pack, "costDelta"));
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = rng.nextInt(index + 1);
    const held = result[index] as T;
    result[index] = result[swap] as T;
    result[swap] = held;
  }
  return result;
}

function validateSeats(seats: readonly GameSeat[]): void {
  if (seats.length < 2 || seats.length > 6) {
    throw new Error(`a Game needs 2–6 Seats, got ${seats.length}`);
  }
  const seen = new Set<number>();
  for (const { seat, monsterId } of seats) {
    if (!Number.isInteger(seat) || seat < 0) {
      throw new Error(`Seat must be a non-negative integer, got ${seat}`);
    }
    if (seen.has(seat)) {
      throw new Error(`duplicate Seat ${seat}`);
    }
    seen.add(seat);
    if (typeof monsterId !== "string" || monsterId.length === 0) {
      throw new Error(`Seat ${seat} needs a Monster id`);
    }
  }
}

/** A deterministic no-op RNG for continuations that cannot need randomness. */
const noRollRng: Rng = { nextInt: () => 0 };
