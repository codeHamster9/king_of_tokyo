import type {
  Decision,
  Face,
  GameView,
  MonsterView,
  ResultView,
  RoomSeat,
  RoomView,
  Snapshot,
  YieldDecision,
  YouView,
} from "@kot/protocol";

export interface SnapshotOptions {
  version?: number;
  serverTime?: string;
  room?: Partial<RoomView>;
  game?: Partial<GameView> | null;
  you?: Partial<YouView>;
}

export function makeSeat(seat: number, overrides: Partial<RoomSeat> = {}): RoomSeat {
  return {
    seat,
    occupied: false,
    monsterId: null,
    ready: false,
    connected: false,
    ...overrides,
  };
}

/** Six Seats, the first two occupied by default (docs/protocol.md v2). */
export function makeRoom(overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: "ABC123",
    phase: "lobby",
    hostSeat: 0,
    gameNumber: 0,
    seats: [
      makeSeat(0, { occupied: true, monsterId: "alienoid", connected: true }),
      makeSeat(1, { occupied: true, monsterId: "cyber-bunny", connected: true }),
      makeSeat(2),
      makeSeat(3),
      makeSeat(4),
      makeSeat(5),
    ],
    lastResult: null,
    ...overrides,
  };
}

export function makeMonster(seat: number, overrides: Partial<MonsterView> = {}): MonsterView {
  return {
    seat,
    monsterId: "alienoid",
    life: 10,
    maxLife: 10,
    vp: 0,
    energy: 0,
    place: "outside",
    keeps: [],
    eliminated: false,
    ...overrides,
  };
}

export function makeGame(overrides: Partial<GameView> = {}): GameView {
  return {
    phase: "awaitingRoll",
    firstSeat: 0,
    turn: { seat: 0, number: 1 },
    monsters: [makeMonster(0), makeMonster(1, { monsterId: "cyber-bunny" })],
    dice: [],
    diceCount: 6,
    rollsUsed: 0,
    throwsPerTurn: 3,
    decisions: [],
    shop: ["card.alien-metabolism", "card.armor-plating", "card.heal"],
    shopCosts: [3, 4, 3],
    deckCount: 19,
    discard: [],
    ...overrides,
  };
}

export function makeSnapshot({
  version = 1,
  serverTime = "2026-01-01T00:00:00.000Z",
  room = {},
  game = null,
  you = {},
}: SnapshotOptions = {}): Snapshot {
  const view = makeRoom(room);
  return {
    version,
    serverTime,
    contentPack: "base-v2",
    room: view,
    game: game === null ? null : { ...makeGame(), ...game },
    you: {
      seat: 0,
      isHost: true,
      isYourTurn: false,
      canAnswerDecision: false,
      private: { peekedCardIds: [] },
      ...you,
    },
  };
}

export function makeDecision(
  overrides: Partial<YieldDecision> & Pick<YieldDecision, "id"> = { id: "decision-1" },
): Decision {
  return {
    seat: 0,
    kind: "yield",
    deadline: "2026-01-01T00:00:30.000Z",
    payload: { attack: 3, wounds: 2, place: "city" },
    responses: ["stay", "leave"],
    ...overrides,
  };
}

export function makeResult(overrides: Partial<ResultView> = {}): ResultView {
  return {
    winnerSeat: 0,
    standings: [
      { seat: 0, monsterId: "alienoid", vp: 20, life: 6, eliminated: false },
      { seat: 1, monsterId: "cyber-bunny", vp: 12, life: 0, eliminated: true },
      { seat: 2, monsterId: "kraken", vp: 9, life: 0, eliminated: true },
    ],
    ...overrides,
  };
}

export const FACES: Face[] = ["1", "2", "3", "heart", "energy", "smash"];
