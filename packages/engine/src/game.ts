import { validateContentPack } from "./content.js";
import type {
  CardDefinition,
  CardEffect,
  Command,
  ContentPack,
  Decision,
  Face,
  GameSeat,
  GameState,
  MonsterState,
  Place,
  Rng,
  Standing,
  TriggerCondition,
  YieldPrompt,
  YieldResponse,
} from "./types.js";

const BASE_DICE = 6;
const MAX_DICE = 8;
const THROWS_PER_TURN = 3;
const SHOP_SLOTS = 3;
const SWEEP_COST = 2;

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
      return commitRoll(game, command, pack);
    case "answerPrompt":
      return answerPrompt(game, command, pack);
    case "answerDecision":
      return answerDecision(game, command, pack);
    case "endTurn":
      return endTurn(game, command);
    case "buy":
      return buy(game, command, pack);
    case "sweep":
      return sweep(game, command);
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
  if (!free && game.rollsUsed >= throwsPerTurn(game, game.turn.seat, pack)) {
    return game;
  }
  const dice = [...game.dice];
  for (const index of reroll) {
    dice[index] = rollFace(rng);
  }
  return { ...game, dice, rollsUsed: free ? game.rollsUsed : game.rollsUsed + 1 };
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
): GameState {
  if (
    game.phase !== "awaitingRoll" ||
    game.result !== null ||
    !actsAs(command, game.turn.seat) ||
    game.rollsUsed === 0
  ) {
    return game;
  }
  return applyResolveDice(game, pack);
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

  // The purchase is one atomic commit: pay, refill the slot, then resolve.
  let next = updateMonster(game, buyer.seat, (monster) => ({
    ...monster,
    energy: monster.energy - cost - load,
  }));
  next = refillShopSlot(next, command.slot);

  if (definition.kind === "keep") {
    next = updateMonster(next, buyer.seat, (monster) => ({
      ...monster,
      keeps: [...monster.keeps, cardId],
      ...(bank === undefined
        ? {}
        : {
            energyBank: {
              cardId,
              energy: load * 2,
              perTurn: bank.perTurn,
            },
          }),
    }));
    next = applyCardEffects(next, buyer.seat, definition.effects, pack);
  } else {
    next = applyCardEffects(next, buyer.seat, definition.effects, pack);
    next = { ...next, discard: [...next.discard, cardId] };
  }
  next = applyBayClosure(next);

  const lastStanding = finishIfLastStanding(next);
  if (lastStanding !== null) {
    return lastStanding;
  }

  // A purchase that eliminates the buyer ends their turn (docs/protocol.md).
  if (monsterAt(next, buyer.seat).eliminated) {
    return advanceTurn(next);
  }
  return next;
}

function sweep(
  game: GameState,
  command: { readonly type: "sweep"; readonly seat?: number },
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
  return { ...next, shop, deck };
}

function endTurn(
  game: GameState,
  command: { readonly type: "endTurn"; readonly seat?: number },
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
    return advanceTurn(game);
  }

  if (current.vp >= 20) {
    return crown(game, current.seat);
  }

  return advanceTurn(game);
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
 * standing Monster crowns immediately.
 */
export function eliminateMonster(game: GameState, seat: number): GameState {
  const monster = monsterAt(game, seat);
  if (game.result !== null || monster.eliminated) {
    return game;
  }

  let next = updateMonster(game, seat, (current) => ({
    ...current,
    life: 0,
    eliminated: true,
    place: "outside" as const,
  }));
  next = recordElimination(next, seat);
  next = discardKeeps(next, seat);
  next = applyBayClosure(next);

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

  return next.turn.seat === seat ? advanceTurn(next) : next;
}

/** Passes the Turn clockwise and applies start-of-Turn Tokyo Victory Points. */
function advanceTurn(game: GameState): GameState {
  const current = monsterAt(game, game.turn.seat);
  const nextSeat = nextLivingSeat(game, current.seat);
  if (nextSeat === null) {
    return crown(game, current.eliminated ? null : current.seat);
  }

  let next: GameState = {
    ...game,
    turn: { seat: nextSeat, number: game.turn.number + 1 },
    phase: "awaitingRoll",
    dice: [],
    rollsUsed: 0,
    prompt: null,
    decisions: [],
    yieldLeaves: [],
    yieldVacated: [],
  };

  // Battery Monster pays out at the owner's start of turn, then empties.
  next = payEnergyBank(next, nextSeat);

  // Starting a Turn in Tokyo scores; a Duel grants 1 Energy instead of 2 VP.
  const nextMonster = monsterAt(next, nextSeat);
  if (nextMonster.place === "city" || nextMonster.place === "bay") {
    const duel = next.monsters.length === 2;
    next = updateMonster(next, nextSeat, (monster) =>
      duel ? { ...monster, energy: monster.energy + 1 } : { ...monster, vp: monster.vp + 2 },
    );
  }
  return next;
}

/**
 * Takes `perTurn` Energy off a Battery Monster at the owner's start of turn and
 * discards the Keep once the card holds none. The bank matches every cube the
 * buyer loaded, so the card starts with twice the load (ADR-0016).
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
  return answerYield(game, prompt.id, command.choice, pack);
}

function answerDecision(
  game: GameState,
  command: {
    readonly type: "answerDecision";
    readonly seat?: number;
    readonly decisionId: string;
    readonly response: YieldResponse;
  },
  pack: ContentPack,
): GameState {
  return answerYield(game, command.decisionId, command.response, pack, command.seat);
}

/**
 * Records one Yield response. Choices collect until the last Decision answers,
 * then the batch resolves as a set (ADR-0023, ADR-0025): both defenders leave
 * means the attacker enters City; one leaves means it takes that vacated Place.
 */
function answerYield(
  game: GameState,
  decisionId: string,
  response: YieldResponse,
  pack: ContentPack,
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
  } else if (hasKeptEffect(next, decision.seat, pack, "noYieldDamage")) {
    // Jets defers the Wound until the defender answers; staying takes it.
    next = applyDeferredWound(next, decision.seat, decision.wounds);
    if (monsterAt(next, decision.seat).eliminated) {
      next = { ...next, yieldVacated: [...(next.yieldVacated ?? []), decision.place] };
    }
  }

  const remaining = decisions.filter((candidate) => candidate.id !== decisionId);
  if (remaining.length > 0) {
    return { ...next, decisions: remaining, prompt: projectPrompt(remaining) };
  }
  return resolveYields(next);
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
 * ADR-0012: numbered sets, Energy, Hearts, then the whole Attack as one batch,
 * then the Yield decision, then Tokyo entry as the last action.
 */
function applyResolveDice(game: GameState, pack: ContentPack): GameState {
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
      energy: monster.energy + energyGain,
      life: Math.min(monster.maxLife, monster.life + healing),
    };
  });

  const attack = smash > 0 ? smash + attackBonus(game, roller.seat, pack) : 0;
  const wounded: { seat: number; lost: number }[] = [];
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
          wounded.push({ seat: target.seat, lost: dealt });
        }
        continue;
      }
      const wound = damageMonster(next, target.seat, attack, pack);
      next = wound.game;
      if (wound.wounded && !monsterAt(next, target.seat).eliminated) {
        wounded.push({ seat: target.seat, lost: wound.lost });
      }
    }
  }

  // Wounds are one batch; Bay closes after the batch if it shrank the table.
  next = applyBayClosure(next);

  const lastStanding = finishIfLastStanding(next);
  if (lastStanding !== null) {
    return lastStanding;
  }

  // Every living Monster wounded in Tokyo answers; City and Bay may both be hit.
  const defenders = clockwiseFrom(next, roller.seat).filter(
    (monster) =>
      !monster.eliminated &&
      (monster.place === "city" || monster.place === "bay") &&
      wounded.some((wound) => wound.seat === monster.seat),
  );
  if (defenders.length > 0) {
    const decisions: Decision[] = defenders.map((defender) => ({
      id: `yield-${next.turn.number}-${defender.seat}`,
      seat: defender.seat,
      kind: "yield",
      attack,
      wounds: wounded.find((wound) => wound.seat === defender.seat)?.lost ?? 0,
      place: defender.place === "bay" ? "bay" : "city",
    }));
    return {
      ...next,
      phase: "awaitingYield",
      prompt: projectPrompt(decisions),
      decisions,
      yieldLeaves: [],
      yieldVacated: [],
    };
  }

  // Entry needs an empty Tokyo; a defender who stayed (even unharmed) blocks it.
  const tokyoStillOccupied = next.monsters.some(
    (monster) => !monster.eliminated && (monster.place === "city" || monster.place === "bay"),
  );
  if (attack > 0 && rollerPlace === "outside" && !tokyoStillOccupied) {
    next = enterTokyo(next, roller.seat);
  }
  return { ...next, phase: "buying", prompt: null };
}

interface DamageResult {
  readonly game: GameState;
  /** True only when at least one Life Point was actually lost. */
  readonly wounded: boolean;
  /** Life Points the defender actually lost, after reduction and the floor. */
  readonly lost: number;
}

/**
 * Applies one damage instance. Armor Plating reduces each instance by 1; a
 * card is one instance, and one Attack is one instance per target.
 */
function damageMonster(
  game: GameState,
  seat: number,
  amount: number,
  pack: ContentPack,
): DamageResult {
  const monster = monsterAt(game, seat);
  if (monster.eliminated) {
    return { game, wounded: false, lost: 0 };
  }
  const dealt = damageAfterReduction(game, seat, amount, pack);
  if (dealt === 0) {
    return { game, wounded: false, lost: 0 };
  }
  const next = loseLife(game, seat, dealt);
  return { game: next, wounded: true, lost: Math.min(monster.life, dealt) };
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

/** Removes Life that already accounts for any reduction or prevention. */
function loseLife(game: GameState, seat: number, amount: number): GameState {
  const monster = monsterAt(game, seat);
  if (monster.eliminated || amount <= 0) {
    return game;
  }
  const life = Math.max(0, monster.life - amount);
  let next = updateMonster(game, seat, (current) =>
    life > 0
      ? { ...current, life }
      : { ...current, life: 0, eliminated: true, place: "outside" as const },
  );
  if (life === 0) {
    next = recordElimination(next, seat);
    next = discardKeeps(next, seat);
  }
  return next;
}

/**
 * A Jets defender's Wound was held back until its Yield answer. Staying applies
 * the already-reduced damage; leaving waives it entirely.
 */
function applyDeferredWound(game: GameState, seat: number, amount: number): GameState {
  return loseLife(game, seat, amount);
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

/**
 * Static conditions the base deck puts on a damage bonus. Only `inTokyo` is
 * authored today; anything else is inert rather than silently true.
 */
function conditionHolds(
  game: GameState,
  seat: number,
  condition: TriggerCondition | undefined,
): boolean {
  if (condition === undefined) {
    return true;
  }
  if (condition.kind === "inTokyo") {
    return monsterAt(game, seat).place !== "outside";
  }
  return false;
}

/** Resolves a card's typed effects once, in printed order. */
function applyCardEffects(
  game: GameState,
  seat: number,
  effects: readonly CardEffect[],
  pack: ContentPack,
): GameState {
  let next = game;
  for (const effect of effects) {
    switch (effect.type) {
      case "gainVp":
        next = updateMonster(next, seat, (monster) => ({
          ...monster,
          vp: monster.vp + effect.amount,
        }));
        break;
      case "heal":
        next = updateMonster(next, seat, (monster) =>
          monster.eliminated
            ? monster
            : {
                ...monster,
                life: Math.min(
                  monster.maxLife,
                  monster.life + effect.amount + passiveAmount(next, seat, pack, "healBonus"),
                ),
              },
        );
        break;
      case "gainEnergy":
        next = updateMonster(next, seat, (monster) => ({
          ...monster,
          energy: monster.energy + effect.amount,
        }));
        break;
      case "maxLife":
        next = updateMonster(next, seat, (monster) => ({
          ...monster,
          maxLife: monster.maxLife + effect.amount,
        }));
        break;
      case "damageSelf":
        next = damageMonster(next, seat, effect.amount, pack).game;
        break;
      case "damageAllOthers": {
        const targets = next.monsters
          .filter((monster) => !monster.eliminated && monster.seat !== seat)
          .map((monster) => monster.seat);
        for (const target of targets) {
          next = damageMonster(next, target, effect.amount, pack).game;
        }
        break;
      }
      case "othersLoseVp":
        next = {
          ...next,
          monsters: next.monsters.map((monster) =>
            monster.seat === seat || monster.eliminated
              ? monster
              : { ...monster, vp: Math.max(0, monster.vp - effect.amount) },
          ),
        };
        break;
      case "othersLoseHalfEnergy":
        next = {
          ...next,
          monsters: next.monsters.map((monster) =>
            monster.seat === seat || monster.eliminated
              ? monster
              : { ...monster, energy: monster.energy - Math.floor(monster.energy / 2) },
          ),
        };
        break;
      // Passive Keep effects are read from the Monster's keeps when needed.
      case "diceCount":
      case "rerolls":
      case "costDelta":
      case "damageReduction":
      case "attacksHitAll":
      case "damageBonus":
      case "healBonus":
      case "noYieldDamage":
      case "rerollFaces":
      case "energyBank":
        break;
      // Death from Above: every other Tokyo occupant leaves, then enter last.
      case "forceYield":
        next = forceYieldTokyo(next, seat);
        break;
      case "takeTokyo":
        next = enterTokyo(next, seat);
        break;
      // v2.1 data: authored and validated now, resolved by the trigger engine.
      case "trigger":
      case "activated":
      case "token":
      case "special":
      case "damageAttackable":
      case "damageNeighbours":
      case "damageAttacker":
      case "damageRollHearts":
      case "preventDamage":
      case "changeDie":
      case "rerollOtherDie":
      case "peekDeck":
      case "refundKeep":
      case "healOther":
      case "gainVpPerEnergy":
      case "buyRevealed":
        break;
    }
  }
  return next;
}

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

/** The number of dice this Monster throws: six, plus Extra Head, capped at eight. */
export function diceCount(game: GameState, seat: number, pack: ContentPack): number {
  return Math.min(MAX_DICE, BASE_DICE + passiveAmount(game, seat, pack, "diceCount"));
}

/** Three throws, plus Giant Brain. */
export function throwsPerTurn(game: GameState, seat: number, pack: ContentPack): number {
  return THROWS_PER_TURN + passiveAmount(game, seat, pack, "rerolls");
}

function cardDefinition(pack: ContentPack, cardId: string): CardDefinition | undefined {
  return pack.cards.find((card) => card.id === cardId);
}

function keptEffects(game: GameState, seat: number, pack: ContentPack): CardEffect[] {
  const monster = monsterAt(game, seat);
  const effects: CardEffect[] = [];
  for (const cardId of monster.keeps) {
    const card = cardDefinition(pack, cardId);
    if (card !== undefined) {
      effects.push(...card.effects);
    }
  }
  return effects;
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

function discardKeeps(game: GameState, seat: number): GameState {
  const monster = monsterAt(game, seat);
  if (monster.keeps.length === 0) {
    return game;
  }
  const cleared = updateMonster(game, seat, (current) => ({
    ...current,
    keeps: [],
    energyBank: undefined,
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
