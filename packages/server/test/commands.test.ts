import { BASE_V1 } from "@kot/content";
import { createGame, createSeededRng, type GameState } from "@kot/engine";
import { describe, expect, it } from "vitest";
import { applyCommand } from "../src/commands.js";
import { createEmptySeat, createRoom, type Room } from "../src/rooms.js";

function baseRoom(): Room {
  const room = createRoom("ABC123", "tok_host", 0);
  const guest = createEmptySeat();
  guest.token = "tok_guest";
  guest.monsterId = "kraken";
  room.seats[1] = guest;
  return room;
}

function seat(room: Room, index: number) {
  const record = room.seats[index];
  if (record === undefined) {
    throw new Error(`no Seat ${index}`);
  }
  return record;
}

function context() {
  return { contentPack: BASE_V1, rng: createSeededRng(7) };
}

function gameWith(overrides: Partial<GameState>): GameState {
  const game = createGame(
    [
      { seat: 0, monsterId: "alienoid" },
      { seat: 1, monsterId: "kraken" },
    ],
    BASE_V1,
    createSeededRng(3),
  );
  return { ...game, turn: { seat: 0, number: 1 }, ...overrides };
}

function playingRoom(game: GameState, version = 4): Room {
  const room = baseRoom();
  room.phase = "playing";
  room.version = version;
  room.game = game;
  return room;
}

describe("applyCommand error mapping", () => {
  it("maps an engine-unchanged roll to illegal_roll", () => {
    const room = playingRoom(gameWith({ phase: "awaitingRoll", rollsUsed: 0, dice: [] }));
    const result = applyCommand(
      room,
      0,
      { type: "roll", reroll: [0], expectedVersion: room.version },
      context(),
    );

    expect(result).toEqual({ ok: false, code: "illegal_roll", message: "that throw is not legal" });
    expect(room.version).toBe(4);
  });

  it("maps an unaffordable buy to illegal_purchase", () => {
    const game = gameWith({ phase: "buying" });
    const room = playingRoom(game);
    const result = applyCommand(
      room,
      0,
      { type: "buy", slot: 0, expectedVersion: room.version },
      context(),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("illegal_purchase");
    }
    expect(room.game).toBe(game);
    expect(room.version).toBe(4);
  });

  it("maps a Command in the wrong phase to illegal_phase", () => {
    const room = playingRoom(gameWith({ phase: "buying" }));
    const result = applyCommand(
      room,
      0,
      { type: "commitRoll", expectedVersion: room.version },
      context(),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("illegal_phase");
    }
  });

  it("rejects a stale version without touching the Room", () => {
    const game = gameWith({ phase: "awaitingRoll", rollsUsed: 0, dice: [] });
    const room = playingRoom(game);
    const result = applyCommand(
      room,
      0,
      { type: "roll", reroll: [], expectedVersion: room.version - 1 },
      context(),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("stale_version");
    }
    expect(room.game).toBe(game);
    expect(room.version).toBe(4);
  });

  it("answers stale_version for a stale Command that would also be illegal", () => {
    const game = gameWith({ phase: "buying" });
    const room = playingRoom(game);
    // Seat 1 is seated but it is Seat 0's turn: authorization would be
    // not_your_turn, yet the stale version must win and mutate nothing.
    const result = applyCommand(
      room,
      1,
      { type: "endTurn", expectedVersion: room.version - 1 },
      context(),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("stale_version");
    }
    expect(room.game).toBe(game);
    expect(room.version).toBe(4);
  });
});

describe("lobby rules", () => {
  it("rejects claiming a Monster another seated Operator holds", () => {
    const room = baseRoom();
    const result = applyCommand(
      room,
      0,
      { type: "claimMonster", monsterId: "kraken", expectedVersion: room.version },
      context(),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("seat_taken");
    }
    expect(room.seats[0]?.monsterId).toBeNull();
  });

  it("requires a claim before Ready", () => {
    const room = baseRoom();
    const result = applyCommand(
      room,
      0,
      { type: "setReady", ready: true, expectedVersion: room.version },
      context(),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("illegal_phase");
    }
    expect(room.seats[0]?.ready).toBe(false);
  });

  it("does not start until every occupied Seat is claimed and Ready", () => {
    const room = baseRoom();
    seat(room, 1).ready = false;
    const result = applyCommand(
      room,
      0,
      { type: "startGame", expectedVersion: room.version },
      context(),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("illegal_phase");
    }
    expect(room.game).toBeNull();
    expect(room.phase).toBe("lobby");
  });

  it("starts the Game, clears lastResult, and increments gameNumber", () => {
    const room = baseRoom();
    room.lastResult = { winnerSeat: 0, standings: [] };
    seat(room, 0).monsterId = "alienoid";
    seat(room, 0).ready = true;
    seat(room, 1).ready = true;

    const result = applyCommand(
      room,
      0,
      { type: "startGame", expectedVersion: room.version },
      context(),
    );

    expect(result.ok).toBe(true);
    expect(room.phase).toBe("playing");
    expect(room.gameNumber).toBe(1);
    expect(room.lastResult).toBeNull();
    expect(room.game?.monsters.map((monster) => monster.monsterId)).toEqual(["alienoid", "kraken"]);
    expect(room.version).toBe(1);
  });

  it("kick revokes the token and returns its sockets for closing", () => {
    const room = baseRoom();
    const socket = { send: () => {}, close: () => {} };
    room.seats[1]?.sockets.add(socket);

    const result = applyCommand(
      room,
      0,
      { type: "kick", seat: 1, expectedVersion: room.version },
      context(),
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.kickedSockets).toEqual([socket]);
    }
    expect(room.revokedTokens.has("tok_guest")).toBe(true);
    expect(room.seats[1]?.token).toBeNull();
  });
});

describe("crown", () => {
  it("turns a 20 VP endTurn into lastResult and a lobby Room", () => {
    const game = gameWith({
      phase: "buying",
      monsters: gameWith({}).monsters.map((monster) =>
        monster.seat === 0 ? { ...monster, vp: 20 } : monster,
      ),
    });
    const room = playingRoom(game);
    const result = applyCommand(
      room,
      0,
      { type: "endTurn", expectedVersion: room.version },
      context(),
    );

    expect(result.ok).toBe(true);
    expect(room.phase).toBe("lobby");
    expect(room.game).toBeNull();
    expect(room.lastResult?.winnerSeat).toBe(0);
    expect(room.lastResult?.standings).toHaveLength(2);
    expect(room.seats.every((seat) => !seat.ready)).toBe(true);
    expect(room.version).toBe(5);
    // Claims survive the crown for the rematch.
    expect(room.seats[0]?.monsterId).toBeNull();
    expect(room.seats[1]?.monsterId).toBe("kraken");
  });
});
