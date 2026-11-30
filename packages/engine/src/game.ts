import { validateContentPack } from "./content.js";
import type {
  Command,
  ContentPack,
  Face,
  GameSeat,
  GameState,
  MonsterState,
  Place,
  Rng,
  Standing,
  YieldPrompt,
} from "./types.js";

const BASE_DICE = 6;
const THROWS_PER_TURN = 3;
const SHOP_SLOTS = 3;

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
    shop: shop.shop,
    deck: shop.deck,
    discard: [],
    result: null,
  };
}

/** Applies one Command. An illegal Command returns the Game unchanged. */
export function step(game: GameState, command: Command, _pack: ContentPack, rng: Rng): GameState {
  switch (command.type) {
    case "roll":
      return roll(game, command, rng);
    case "commitRoll":
      return commitRoll(game, command);
    case "answerPrompt":
      return answerPrompt(game, command);
    case "endTurn":
      return endTurn(game, command);
    default:
      // A malformed runtime Command is illegal and changes nothing.
      return game;
  }
}

function roll(
  game: GameState,
  command: { readonly type: "roll"; readonly seat?: number; readonly reroll: readonly number[] },
  rng: Rng,
): GameState {
  if (
    game.phase !== "awaitingRoll" ||
    game.result !== null ||
    !actsAs(command, game.turn.seat) ||
    game.rollsUsed >= THROWS_PER_TURN
  ) {
    return game;
  }

  if (game.rollsUsed === 0) {
    if (command.reroll.length !== 0) {
      return game;
    }
    const dice: Face[] = [];
    for (let index = 0; index < BASE_DICE; index += 1) {
      dice.push(rollFace(rng));
    }
    return { ...game, dice, rollsUsed: 1 };
  }

  if (!isRerollSet(command.reroll, game.dice.length)) {
    return game;
  }
  const reroll = [...command.reroll].sort((left, right) => left - right);
  const dice = [...game.dice];
  for (const index of reroll) {
    dice[index] = rollFace(rng);
  }
  return { ...game, dice, rollsUsed: game.rollsUsed + 1 };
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
): GameState {
  if (
    game.phase !== "awaitingRoll" ||
    game.result !== null ||
    !actsAs(command, game.turn.seat) ||
    game.rollsUsed === 0
  ) {
    return game;
  }
  return applyResolveDice(game);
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
    return game;
  }

  if (current.vp >= 20) {
    return crown(game, current.seat);
  }

  const nextSeat = nextLivingSeat(game, current.seat);
  if (nextSeat === null) {
    return crown(game, current.seat);
  }

  let next: GameState = {
    ...game,
    turn: { seat: nextSeat, number: game.turn.number + 1 },
    phase: "awaitingRoll",
    dice: [],
    rollsUsed: 0,
    prompt: null,
  };

  // Starting a Turn in Tokyo scores; a Duel scores 1 instead of 2.
  const nextMonster = monsterAt(next, nextSeat);
  if (nextMonster.place === "city" || nextMonster.place === "bay") {
    const gain = next.monsters.length === 2 ? 1 : 2;
    next = updateMonster(next, nextSeat, (monster) => ({ ...monster, vp: monster.vp + gain }));
  }
  return next;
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

  if (command.choice === "stay") {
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
function applyResolveDice(game: GameState): GameState {
  const roller = monsterAt(game, game.turn.seat);
  const rollerPlace = roller.place;

  let vpGain = 0;
  let energyGain = 0;
  let hearts = 0;
  let smash = 0;
  for (const face of game.dice) {
    if (face === "1") vpGain += 1;
    else if (face === "2") vpGain += 2;
    else if (face === "3") vpGain += 3;
    else if (face === "energy") energyGain += 1;
    else if (face === "heart") hearts += 1;
    else if (face === "smash") smash += 1;
  }

  let next = updateMonster(game, roller.seat, (monster) => ({
    ...monster,
    vp: monster.vp + vpGain,
    energy: monster.energy + energyGain,
    life:
      monster.place === "outside" ? Math.min(monster.maxLife, monster.life + hearts) : monster.life,
  }));

  const wounded: number[] = [];
  if (smash > 0) {
    const targets = next.monsters.filter(
      (monster) =>
        !monster.eliminated &&
        monster.seat !== roller.seat &&
        isOtherSideOfTokyo(rollerPlace, monster.place),
    );
    for (const target of targets) {
      next = woundMonster(next, target.seat, smash);
      if (monsterAt(next, target.seat).eliminated) {
        next = discardKeeps(next, target.seat);
      } else {
        wounded.push(target.seat);
      }
    }
  }

  const lastStanding = finishIfLastStanding(next);
  if (lastStanding !== null) {
    return lastStanding;
  }

  // Yield is decided by a living Monster in Tokyo after its Wounds.
  const defender = clockwiseFrom(next, roller.seat).find(
    (monster) =>
      !monster.eliminated &&
      (monster.place === "city" || monster.place === "bay") &&
      wounded.includes(monster.seat),
  );
  if (defender !== undefined) {
    const prompt: YieldPrompt = {
      id: `yield-${next.turn.number}-${defender.seat}`,
      seat: defender.seat,
      kind: "yield",
    };
    return { ...next, phase: "awaitingYield", prompt };
  }

  if (smash > 0 && rollerPlace === "outside") {
    next = enterTokyo(next, roller.seat);
  }
  return { ...next, phase: "buying", prompt: null };
}

function woundMonster(game: GameState, seat: number, amount: number): GameState {
  return updateMonster(game, seat, (monster) => {
    if (monster.eliminated) {
      return monster;
    }
    const life = Math.max(0, monster.life - amount);
    if (life > 0) {
      return { ...monster, life };
    }
    return { ...monster, life: 0, eliminated: true, place: "outside" };
  });
}

function discardKeeps(game: GameState, seat: number): GameState {
  const monster = monsterAt(game, seat);
  if (monster.keeps.length === 0) {
    return game;
  }
  const cleared = updateMonster(game, seat, (current) => ({ ...current, keeps: [] }));
  return { ...cleared, discard: [...cleared.discard, ...monster.keeps] };
}

/** City and Bay are both Tokyo: they share one side of the boundary. */
function isOtherSideOfTokyo(roller: Place, target: Place): boolean {
  if (roller === "outside") {
    return target === "city" || target === "bay";
  }
  return target === "outside";
}

function clockwiseFrom(game: GameState, seat: number): MonsterState[] {
  const ordered = [...game.monsters].sort((left, right) => left.seat - right.seat);
  const index = ordered.findIndex((monster) => monster.seat === seat);
  if (index < 0) {
    return ordered;
  }
  return [...ordered.slice(index + 1), ...ordered.slice(0, index + 1)];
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
  const place: Place | null = !cityTaken ? "city" : !bayTaken ? "bay" : null;
  if (place === null) {
    return game;
  }
  const duel = game.monsters.length === 2;
  return updateMonster(game, seat, (current) => ({
    ...current,
    place,
    vp: current.vp + (duel ? 0 : 1),
    energy: current.energy + (duel ? 1 : 0),
  }));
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
    result: { winnerSeat, standings: standings(game) },
  };
}

function standings(game: GameState): Standing[] {
  return [...game.monsters]
    .sort((left, right) => left.seat - right.seat)
    .map((monster) => ({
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
  if (seats.length < 2 || seats.length > 4) {
    throw new Error(`a Game needs 2–4 Seats, got ${seats.length}`);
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
