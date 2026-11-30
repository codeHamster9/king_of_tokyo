import { FIXTURE_PACK } from "@kot/engine/testing";
import type { ContentPack, Face, GameSeat, GameState, MonsterState, Rng } from "../src/index.js";
import { createGame } from "../src/index.js";

export const FACE_ORDER: readonly Face[] = ["1", "2", "3", "heart", "energy", "smash"];

export const pack: ContentPack = FIXTURE_PACK;

/** An RNG that always answers 0, so the first Seat is the first Seat given. */
export const firstSeatRng: Rng = { nextInt: () => 0 };

/** A scripted RNG: each call answers with the next face, in order. */
export function scriptedRng(...faces: Face[]): Rng {
  let index = 0;
  return {
    nextInt(maxExclusive) {
      const face = faces[index];
      index += 1;
      if (face === undefined) {
        throw new Error(`scripted RNG exhausted after ${faces.length} throws`);
      }
      const value = FACE_ORDER.indexOf(face);
      if (value < 0 || value >= maxExclusive) {
        throw new Error(`face ${face} (${value}) is outside 0..${maxExclusive}`);
      }
      return value;
    },
  };
}

export function seats(...monsterIds: string[]): GameSeat[] {
  return monsterIds.map((monsterId, seat) => ({ seat, monsterId }));
}

export const MONSTER_IDS = [
  "alienoid",
  "cyber-bunny",
  "gigazaur",
  "kraken",
  "meka-dragon",
  "the-king",
] as const;

export function newGame(count = 2): GameState {
  return createGame(seats(...MONSTER_IDS.slice(0, count)), pack, firstSeatRng);
}

/** Creates a Game whose first Seat is the Seat at `firstIndex` in seat order. */
export function newGameFirst(firstIndex: number, count = 2): GameState {
  let first = true;
  const rng: Rng = {
    nextInt(maxExclusive) {
      if (first) {
        first = false;
        return firstIndex % maxExclusive;
      }
      return 0;
    },
  };
  return createGame(seats(...MONSTER_IDS.slice(0, count)), pack, rng);
}

export function six(...faces: Face[]): Face[] {
  if (faces.length !== 6) {
    throw new Error(`six needs 6 faces, got ${faces.length}`);
  }
  return faces;
}

/** Patch a Monster for scenario setup; production code is the only writer otherwise. */
export function withMonster(
  game: GameState,
  seat: number,
  patch: Partial<MonsterState>,
): GameState {
  return {
    ...game,
    monsters: game.monsters.map((monster) =>
      monster.seat === seat ? { ...monster, ...patch } : monster,
    ),
  };
}

export function monster(game: GameState, seat: number): MonsterState {
  const found = game.monsters.find((candidate) => candidate.seat === seat);
  if (found === undefined) {
    throw new Error(`no Monster at seat ${seat}`);
  }
  return found;
}

export function living(game: GameState): MonsterState[] {
  return game.monsters.filter((candidate) => !candidate.eliminated);
}
