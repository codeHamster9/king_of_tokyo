import { describe, expect, it } from "vitest";
import type { CommandV2, Decision, PrivateView, SnapshotV2 } from "../src/index.js";
import {
  PROTOCOL_VERSION as V1_PROTOCOL_VERSION,
  commandSchema as v1CommandSchema,
  normalizeRoomCode as v1NormalizeRoomCode,
  seatSchema as v1SeatSchema,
  snapshotSchema as v1SnapshotSchema,
  v2,
} from "../src/index.js";

const roomSeats = Array.from({ length: 6 }, (_, seat) => ({
  seat,
  occupied: seat < 3,
  monsterId: seat < 3 ? ["alienoid", "kraken", "cyberbunny"][seat] : null,
  ready: false,
  connected: seat < 3,
}));

const snapshot = {
  version: 12,
  serverTime: "2026-12-06T12:00:00.000Z",
  contentPack: "base-v2",
  room: {
    code: "ABC123",
    phase: "playing" as const,
    hostSeat: 0,
    gameNumber: 1,
    seats: roomSeats,
    lastResult: null,
  },
  game: {
    phase: "awaitingYield" as const,
    firstSeat: 0,
    turn: { seat: 0, number: 2 },
    monsters: [
      {
        seat: 0,
        monsterId: "alienoid",
        life: 10,
        maxLife: 10,
        vp: 4,
        energy: 2,
        place: "city" as const,
        keeps: [],
        eliminated: false,
      },
      {
        seat: 1,
        monsterId: "kraken",
        life: 8,
        maxLife: 10,
        vp: 1,
        energy: 0,
        place: "bay" as const,
        keeps: ["card.heal"],
        eliminated: false,
      },
      {
        seat: 2,
        monsterId: "cyberbunny",
        life: 10,
        maxLife: 10,
        vp: 0,
        energy: 1,
        place: "outside" as const,
        keeps: [],
        eliminated: false,
      },
    ],
    dice: ["1", "2", "3", "heart", "energy", "smash"] as const,
    diceCount: 6,
    rollsUsed: 1,
    throwsPerTurn: 3,
    decisions: [
      {
        id: "decision-12-1",
        seat: 0,
        kind: "yield" as const,
        deadline: "2026-12-06T12:00:10.000Z",
        payload: { attack: 4, wounds: 2, place: "city" as const },
        responses: ["stay", "leave"] as const,
      },
      {
        id: "decision-12-2",
        seat: 1,
        kind: "yield" as const,
        deadline: "2026-12-06T12:00:30.000Z",
        payload: { attack: 4, wounds: 2, place: "bay" as const },
        responses: ["stay", "leave"] as const,
      },
    ],
    shop: ["card.heal", "card.tanks", null],
    shopCosts: [3, 4, null],
    deckCount: 17,
    discard: [],
  },
  you: {
    seat: 0,
    isHost: true,
    isYourTurn: true,
    canAnswerDecision: true,
    private: { peekedCardIds: [] },
  },
};

describe("protocol v2 versioning", () => {
  it("keeps v1 exported and adds v2 beside it", () => {
    expect(V1_PROTOCOL_VERSION).toBe(1);
    expect(v2.PROTOCOL_VERSION).toBe(2);
    expect(v2.CONTENT_PACK).toBe("base-v2");
  });

  it("normalizes Room codes with the same v1 function, not a copy", () => {
    expect(v2.normalizeRoomCode).toBe(v1NormalizeRoomCode);
    expect(v2.normalizeRoomCode(" abci0o ")).toBe("ABC100");
    expect(v2.CROCKFORD_ALPHABET).toBe("0123456789ABCDEFGHJKMNPQRSTVWXYZ");
  });

  it("exposes named v2 types beside the namespace", () => {
    const parsed: SnapshotV2 = v2.snapshotSchema.parse(snapshot);
    const first: Decision | undefined = parsed.game?.decisions[0];
    const hidden: PrivateView = parsed.you.private;
    const command: CommandV2 = {
      expectedVersion: 12,
      type: "answerDecision",
      decisionId: "decision-12-1",
      response: "stay",
    };

    expect(first?.kind).toBe("yield");
    expect(hidden.peekedCardIds).toEqual([]);
    expect(v2.commandSchema.parse(command)).toEqual(command);
  });

  it("allows six Seats in v2 while v1 still allows exactly four", () => {
    expect(v2.seatSchema.safeParse(5).success).toBe(true);
    expect(v2.seatSchema.safeParse(6).success).toBe(false);
    expect(v1SeatSchema.safeParse(5).success).toBe(false);
    expect(v2.roomViewSchema.safeParse(snapshot.room).success).toBe(true);
    expect(
      v2.roomViewSchema.safeParse({ ...snapshot.room, seats: roomSeats.slice(0, 4) }).success,
    ).toBe(false);
  });
});

describe("protocol v2 decisions", () => {
  it("accepts several pending Decisions, each with its own absolute deadline", () => {
    const parsed = v2.snapshotSchema.parse(snapshot);
    expect(parsed.game?.decisions.map((decision) => decision.deadline)).toEqual([
      "2026-12-06T12:00:10.000Z",
      "2026-12-06T12:00:30.000Z",
    ]);
    expect(v2.gameViewSchema.safeParse({ ...snapshot.game, decisions: [] }).success).toBe(true);
  });

  it("requires a deadline on every Decision and rejects a non-ISO one", () => {
    const noDeadline = snapshot.game.decisions.map(({ deadline: _deadline, ...rest }) => rest);
    expect(v2.gameViewSchema.safeParse({ ...snapshot.game, decisions: noDeadline }).success).toBe(
      false,
    );

    const badDeadline = snapshot.game.decisions.map((decision) => ({
      ...decision,
      deadline: "in thirty seconds",
    }));
    expect(v2.gameViewSchema.safeParse({ ...snapshot.game, decisions: badDeadline }).success).toBe(
      false,
    );
  });

  it("requires the typed yield payload and its allowed responses", () => {
    const noPayload = snapshot.game.decisions.map(({ payload: _payload, ...rest }) => rest);
    expect(v2.gameViewSchema.safeParse({ ...snapshot.game, decisions: noPayload }).success).toBe(
      false,
    );

    const noResponses = snapshot.game.decisions.map(({ responses: _responses, ...rest }) => rest);
    expect(v2.gameViewSchema.safeParse({ ...snapshot.game, decisions: noResponses }).success).toBe(
      false,
    );

    for (const place of ["tokyo", "outside"]) {
      const badPlace = snapshot.game.decisions.map((decision) => ({
        ...decision,
        payload: { ...decision.payload, place },
      }));
      expect(v2.gameViewSchema.safeParse({ ...snapshot.game, decisions: badPlace }).success).toBe(
        false,
      );
    }
  });

  it("rejects an unknown Decision kind", () => {
    const decisions = snapshot.game.decisions.map((decision) => ({
      ...decision,
      kind: "waltz",
    }));
    expect(v2.gameViewSchema.safeParse({ ...snapshot.game, decisions }).success).toBe(false);
  });

  it("answers a Decision with decisionId and a stay/leave response", () => {
    expect(
      v2.commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "decision-12-1",
        response: "leave",
      }).success,
    ).toBe(true);

    expect(
      v2.commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "decision-12-1",
        response: "stay",
      }).success,
    ).toBe(true);

    expect(
      v2.commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "decision-12-1",
        response: "dance",
      }).success,
    ).toBe(false);

    expect(
      v2.commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "",
        response: "stay",
      }).success,
    ).toBe(false);
  });

  it("carries the optional Battery Monster Energy load on buy", () => {
    const bare = { expectedVersion: 3, type: "buy" as const, slot: 1 as const };
    const loaded = { ...bare, energy: 2 };

    expect(v2.commandSchema.parse(bare)).toEqual(bare);
    expect(v2.commandSchema.parse(loaded)).toEqual(loaded);
    expect(v2.commandSchema.safeParse({ ...bare, energy: -1 }).success).toBe(false);
  });

  it("shares the join close codes with v1", () => {
    expect(v2.CLOSE_CODES).toEqual({
      unknown_room: { code: 4404, reason: "unknown_room" },
      token_revoked: { code: 4403, reason: "token_revoked" },
      room_full: { code: 4409, reason: "room_full" },
      game_in_progress: { code: 4410, reason: "game_in_progress" },
    });
    expect(v2.closeReasonForCode(4409)).toBe("room_full");
  });

  it("replaces answerPrompt with answerDecision", () => {
    expect(
      v2.commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerPrompt",
        promptId: "prompt-1",
        choice: "stay",
      }).success,
    ).toBe(false);
    expect(
      v1CommandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "decision-1",
        response: "stay",
      }).success,
    ).toBe(false);
  });

  it("carries stale_version with the current Snapshot so a stale Command mutates nothing", () => {
    expect(
      v2.serverMessageSchema.safeParse({
        type: "error",
        code: "stale_version",
        message: "stale",
        snapshot,
      }).success,
    ).toBe(true);
    expect(v2.errorCodeSchema.safeParse("stale_version").success).toBe(true);
    expect(v2.errorCodeSchema.safeParse("unknown_decision").success).toBe(true);
    expect(v2.errorCodeSchema.safeParse("unknown_prompt").success).toBe(false);
  });
});

describe("protocol v2 personalization and redaction", () => {
  it("keeps `you` as the only personalized block and nests hidden knowledge in you.private", () => {
    const viewerA = v2.snapshotSchema.parse(snapshot);
    const viewerB = v2.snapshotSchema.parse({
      ...snapshot,
      you: {
        seat: 1,
        isHost: false,
        isYourTurn: false,
        canAnswerDecision: true,
        private: { peekedCardIds: ["card.heal"] },
      },
    });

    expect(viewerA.game).toEqual(viewerB.game);
    expect(viewerA.room).toEqual(viewerB.room);
    expect(viewerA.you).not.toEqual(viewerB.you);
    expect(viewerB.you.private.peekedCardIds).toEqual(["card.heal"]);
  });

  it("drops a private block outside you instead of accepting it as shared state", () => {
    expect(v2.gameViewSchema.safeParse({ ...snapshot.game, private: {} }).success).toBe(true);
    expect(v2.gameViewSchema.parse({ ...snapshot.game, private: {} })).not.toHaveProperty(
      "private",
    );
    expect(v2.roomViewSchema.parse({ ...snapshot.room, private: {} })).not.toHaveProperty(
      "private",
    );
  });

  it("requires you.private even when the Operator has seen no hidden cards", () => {
    const you = {
      seat: 0,
      isHost: true,
      isYourTurn: true,
      canAnswerDecision: false,
    };
    expect(v2.youViewSchema.safeParse(you).success).toBe(false);
    expect(v2.youViewSchema.safeParse({ ...you, private: {} }).success).toBe(false);
    expect(v2.youViewSchema.safeParse({ ...you, private: { peekedCardIds: [] } }).success).toBe(
      true,
    );
  });

  it("has no place for deck order or tokens in a Snapshot", () => {
    expect(Object.keys(v2.snapshotSchema.shape).sort()).toEqual([
      "contentPack",
      "game",
      "room",
      "serverTime",
      "version",
      "you",
    ]);
    expect(Object.keys(v2.gameViewSchema.shape)).not.toContain("deck");
    expect(Object.keys(v2.gameViewSchema.shape)).not.toContain("tokens");
    expect(Object.keys(v2.snapshotSchema.shape)).not.toContain("tokens");

    const stripped = v2.snapshotSchema.parse({
      ...snapshot,
      tokens: ["secret"],
      game: { ...snapshot.game, deck: ["card.heal", "card.tanks"], tokens: ["secret"] },
    });
    expect(stripped).not.toHaveProperty("tokens");
    const game = stripped.game as Record<string, unknown>;
    expect(game).not.toHaveProperty("deck");
    expect(game).not.toHaveProperty("tokens");
  });

  it("pins the v2 content pack literal and leaves v1 free", () => {
    expect(v2.snapshotSchema.safeParse({ ...snapshot, contentPack: "base-v1" }).success).toBe(
      false,
    );

    const v1Lobby = {
      version: 1,
      serverTime: "2026-12-06T12:00:00.000Z",
      contentPack: "base-v1",
      room: { ...snapshot.room, phase: "lobby", gameNumber: 0, seats: roomSeats.slice(0, 4) },
      game: null,
      you: { seat: 0, isHost: true, isYourTurn: false, canAnswerPrompt: false },
    };
    expect(v1SnapshotSchema.parse(v1Lobby).contentPack).toBe("base-v1");
  });
});
