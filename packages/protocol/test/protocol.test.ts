import { describe, expect, it } from "vitest";
import {
  CLOSE_CODES,
  commandSchema,
  errorCodeSchema,
  normalizeRoomCode,
  serverMessageSchema,
  snapshotSchema,
} from "../src/index.js";

const snapshot = {
  version: 7,
  serverTime: "2026-11-30T12:00:00.000Z",
  contentPack: "base-v1",
  room: {
    code: "ABC123",
    phase: "playing" as const,
    hostSeat: 0,
    gameNumber: 1,
    seats: [
      { seat: 0, occupied: true, monsterId: "alienoid", ready: false, connected: true },
      { seat: 1, occupied: true, monsterId: "kraken", ready: false, connected: false },
      { seat: 2, occupied: false, monsterId: null, ready: false, connected: false },
      { seat: 3, occupied: false, monsterId: null, ready: false, connected: false },
    ],
    lastResult: null,
  },
  game: {
    phase: "awaitingRoll" as const,
    firstSeat: 0,
    turn: { seat: 0, number: 1 },
    monsters: [
      {
        seat: 0,
        monsterId: "alienoid",
        life: 10,
        maxLife: 10,
        vp: 0,
        energy: 0,
        place: "outside" as const,
        keeps: [],
        eliminated: false,
      },
    ],
    dice: ["1", "2", "3", "heart", "energy", "smash"] as const,
    diceCount: 6,
    rollsUsed: 1,
    throwsPerTurn: 3,
    prompt: {
      id: "yield-1-1",
      seat: 1,
      kind: "yield" as const,
      deadline: "2026-11-30T12:00:30.000Z",
      attack: 3,
      wounds: 2,
    },
    shop: ["card.heal", null, "card.tanks"],
    shopCosts: [3, null, 4],
    deckCount: 19,
    discard: [],
  },
  you: { seat: 0, isHost: true, isYourTurn: true, canAnswerPrompt: false },
};

describe("room codes", () => {
  it("normalizes Crockford input: case, I/L to 1, O to 0", () => {
    expect(normalizeRoomCode(" abci0o ")).toBe("ABC100");
    expect(normalizeRoomCode("ABCIL0")).toBe("ABC110");
    expect(normalizeRoomCode("abc123")).toBe("ABC123");
  });
});

describe("protocol command schema", () => {
  it("parses every documented Command with its expectedVersion", () => {
    const commands = [
      { expectedVersion: 0, type: "claimMonster", monsterId: "alienoid" },
      { expectedVersion: 0, type: "releaseMonster" },
      { expectedVersion: 0, type: "setReady", ready: true },
      { expectedVersion: 0, type: "startGame" },
      { expectedVersion: 0, type: "kick", seat: 3 },
      { expectedVersion: 0, type: "roll", reroll: [] },
      { expectedVersion: 0, type: "roll", reroll: [0, 2] },
      { expectedVersion: 0, type: "commitRoll" },
      { expectedVersion: 0, type: "buy", slot: 2 },
      { expectedVersion: 0, type: "sweep" },
      { expectedVersion: 0, type: "endTurn" },
      { expectedVersion: 0, type: "answerPrompt", promptId: "yield-1-1", choice: "stay" },
    ] as const;

    for (const command of commands) {
      expect(commandSchema.safeParse(command).success).toBe(true);
    }
  });

  it("rejects a missing or negative expectedVersion", () => {
    expect(commandSchema.safeParse({ type: "sweep" }).success).toBe(false);
    expect(commandSchema.safeParse({ type: "sweep", expectedVersion: -1 }).success).toBe(false);
    expect(commandSchema.safeParse({ type: "sweep", expectedVersion: 1.5 }).success).toBe(false);
  });

  it("rejects an unknown command type and an out-of-range buy slot", () => {
    expect(commandSchema.safeParse({ type: "dance", expectedVersion: 0 }).success).toBe(false);
    expect(commandSchema.safeParse({ type: "buy", expectedVersion: 0, slot: 3 }).success).toBe(
      false,
    );
  });
});

describe("protocol snapshot schema", () => {
  it("parses a complete personalized Snapshot", () => {
    expect(snapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it("requires exactly four Seats and three Shop slots and costs", () => {
    const short = {
      ...snapshot,
      room: { ...snapshot.room, seats: snapshot.room.seats.slice(0, 3) },
    };
    expect(snapshotSchema.safeParse(short).success).toBe(false);

    const shop = { ...snapshot, game: snapshot.game && { ...snapshot.game, shop: [null] } };
    expect(snapshotSchema.safeParse(shop).success).toBe(false);

    const costs = { ...snapshot, game: snapshot.game && { ...snapshot.game, shopCosts: [1, 2] } };
    expect(snapshotSchema.safeParse(costs).success).toBe(false);
  });

  it("accepts a fourth throw and a null Game in the lobby", () => {
    const fourth = { ...snapshot, game: snapshot.game && { ...snapshot.game, rollsUsed: 4 } };
    expect(snapshotSchema.safeParse(fourth).success).toBe(true);
    expect(snapshotSchema.safeParse({ ...snapshot, game: null }).success).toBe(true);
  });

  it("rejects a non-ISO serverTime", () => {
    expect(snapshotSchema.safeParse({ ...snapshot, serverTime: "yesterday" }).success).toBe(false);
  });
});

describe("protocol messages", () => {
  it("validates Snapshot and error messages", () => {
    expect(serverMessageSchema.safeParse({ type: "snapshot", snapshot }).success).toBe(true);
    expect(
      serverMessageSchema.safeParse({
        type: "error",
        code: "stale_version",
        message: "stale",
        snapshot,
      }).success,
    ).toBe(true);
    expect(
      serverMessageSchema.safeParse({ type: "error", code: "not_host", message: "no" }).success,
    ).toBe(true);
  });

  it("pins the documented ErrorCode set", () => {
    for (const code of [
      "stale_version",
      "not_seated",
      "not_host",
      "illegal_phase",
      "not_your_turn",
      "illegal_roll",
      "illegal_purchase",
      "unknown_prompt",
      "seat_taken",
      "unknown_command",
    ]) {
      expect(errorCodeSchema.safeParse(code).success).toBe(true);
    }
    expect(errorCodeSchema.safeParse("room_capacity").success).toBe(false);
  });

  it("pins the join close codes", () => {
    expect(CLOSE_CODES).toEqual({
      unknown_room: { code: 4404, reason: "unknown_room" },
      token_revoked: { code: 4403, reason: "token_revoked" },
      room_full: { code: 4409, reason: "room_full" },
      game_in_progress: { code: 4410, reason: "game_in_progress" },
    });
  });
});
