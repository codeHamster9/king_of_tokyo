import { describe, expect, it } from "vitest";
import type { Command, Decision, PrivateView, Snapshot } from "../src/index.js";
import {
  CLOSE_CODES,
  CONTENT_PACK,
  CROCKFORD_ALPHABET,
  closeReasonForCode,
  commandSchema,
  DECISION_KINDS,
  decisionSchema,
  errorCodeSchema,
  gameViewSchema,
  MAX_SEATS,
  normalizeRoomCode,
  PROTOCOL_VERSION,
  roomViewSchema,
  seatSchema,
  serverMessageSchema,
  snapshotSchema,
  youViewSchema,
} from "../src/index.js";

const roomSeats = Array.from({ length: 6 }, (_, seat) => ({
  seat,
  occupied: seat < 3,
  monsterId: seat < 3 ? ["alienoid", "kraken", "cyber-bunny"][seat] : null,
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
    turn: { seat: 0, number: 2, dicePenalty: 0 },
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
        tokens: { poison: 0, shrink: 0, smoke: 0 },
        mimic: null,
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
        tokens: { poison: 1, shrink: 0, smoke: 0 },
        mimic: null,
        eliminated: false,
      },
    ],
    dice: ["1", "2", "smash", "smash", "heart", "energy"] as const,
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
    extraTurns: [],
    shields: [],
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

describe("protocol versioning", () => {
  it("speaks only v2 and carries the base-v2 content pack", () => {
    expect(PROTOCOL_VERSION).toBe(2);
    expect(CONTENT_PACK).toBe("base-v2");
    expect(MAX_SEATS).toBe(6);
  });

  it("normalizes Room codes with the shared function", () => {
    expect(normalizeRoomCode(" abci0o ")).toBe("ABC100");
    expect(CROCKFORD_ALPHABET).toBe("0123456789ABCDEFGHJKMNPQRSTVWXYZ");
  });

  it("parses the Snapshot with the plain v2 types", () => {
    const parsed: Snapshot = snapshotSchema.parse(snapshot);
    const first: Decision | undefined = parsed.game?.decisions[0];
    const hidden: PrivateView = parsed.you.private;
    const command: Command = {
      expectedVersion: 12,
      type: "answerDecision",
      decisionId: "decision-12-1",
      response: "stay",
    };

    expect(first?.kind).toBe("yield");
    expect(hidden.peekedCardIds).toEqual([]);
    expect(commandSchema.parse(command)).toEqual(command);
  });

  it("allows six Seats and requires exactly six in a Room view", () => {
    expect(seatSchema.safeParse(5).success).toBe(true);
    expect(seatSchema.safeParse(6).success).toBe(false);
    expect(roomViewSchema.safeParse(snapshot.room).success).toBe(true);
    expect(
      roomViewSchema.safeParse({ ...snapshot.room, seats: roomSeats.slice(0, 4) }).success,
    ).toBe(false);
  });
});

describe("decisions", () => {
  it("accepts several pending Decisions, each with its own absolute deadline", () => {
    const parsed = snapshotSchema.parse(snapshot);
    expect(parsed.game?.decisions.map((decision) => decision.deadline)).toEqual([
      "2026-12-06T12:00:10.000Z",
      "2026-12-06T12:00:30.000Z",
    ]);
    expect(gameViewSchema.safeParse({ ...snapshot.game, decisions: [] }).success).toBe(true);
  });

  it("requires a deadline on every Decision and rejects a non-ISO one", () => {
    const noDeadline = snapshot.game.decisions.map(({ deadline: _deadline, ...rest }) => rest);
    expect(gameViewSchema.safeParse({ ...snapshot.game, decisions: noDeadline }).success).toBe(
      false,
    );

    const badDeadline = snapshot.game.decisions.map((decision) => ({
      ...decision,
      deadline: "in thirty seconds",
    }));
    expect(gameViewSchema.safeParse({ ...snapshot.game, decisions: badDeadline }).success).toBe(
      false,
    );
  });

  it("requires the typed yield payload and its allowed responses", () => {
    const noPayload = snapshot.game.decisions.map(({ payload: _payload, ...rest }) => rest);
    expect(gameViewSchema.safeParse({ ...snapshot.game, decisions: noPayload }).success).toBe(
      false,
    );

    const noResponses = snapshot.game.decisions.map(({ responses: _responses, ...rest }) => rest);
    expect(gameViewSchema.safeParse({ ...snapshot.game, decisions: noResponses }).success).toBe(
      false,
    );

    for (const place of ["tokyo", "outside"]) {
      const badPlace = snapshot.game.decisions.map((decision) => ({
        ...decision,
        payload: { ...decision.payload, place },
      }));
      expect(gameViewSchema.safeParse({ ...snapshot.game, decisions: badPlace }).success).toBe(
        false,
      );
    }
  });

  it("rejects an unknown Decision kind", () => {
    const decisions = snapshot.game.decisions.map((decision) => ({
      ...decision,
      kind: "waltz",
    }));
    expect(gameViewSchema.safeParse({ ...snapshot.game, decisions }).success).toBe(false);
  });

  it("accepts the v2.1 choice, mimic, and extra-turn kinds with their payloads", () => {
    expect(DECISION_KINDS).toEqual(["yield", "choice", "mimic", "extraTurn"]);

    const choice = {
      id: "choice-2-0-1",
      seat: 0,
      kind: "choice" as const,
      deadline: "2026-12-06T12:00:15.000Z",
      payload: {
        event: "startOfTurn" as const,
        cardId: "card.psychic-probe",
        triggerIndex: 0,
        source: 1,
        choice: "targetMonster" as const,
        options: ["1"],
      },
      responses: ["accept", "pass"] as const,
    };
    const mimic = {
      id: "mimic-2-0-2",
      seat: 0,
      kind: "mimic" as const,
      deadline: "2026-12-06T12:00:15.000Z",
      payload: { source: 0, options: ["card.armor-plating"], cost: 0 },
      responses: ["accept", "pass"] as const,
    };
    const extraTurn = {
      id: "extra-2-0-3",
      seat: 0,
      kind: "extraTurn" as const,
      deadline: "2026-12-06T12:00:15.000Z",
      payload: { source: 0, dicePenalty: 1, cardId: "card.freeze-time" },
      responses: ["accept", "pass"] as const,
    };

    for (const decision of [choice, mimic, extraTurn]) {
      expect(decisionSchema.safeParse(decision).success).toBe(true);
    }

    expect(
      gameViewSchema.safeParse({
        ...snapshot.game,
        // Yields and v2.1 pauses coexist in the same list.
        decisions: [...snapshot.game.decisions, choice, mimic, extraTurn],
      }).success,
    ).toBe(true);
  });

  it("requires the payload that belongs to each v2.1 kind", () => {
    expect(
      decisionSchema.safeParse({
        id: "choice-1",
        seat: 0,
        kind: "choice",
        deadline: "2026-12-06T12:00:15.000Z",
        payload: { source: 0 },
        responses: ["accept", "pass"],
      }).success,
    ).toBe(false);

    expect(
      decisionSchema.safeParse({
        id: "mimic-1",
        seat: 0,
        kind: "mimic",
        deadline: "2026-12-06T12:00:15.000Z",
        payload: { source: "north", options: [], cost: 0 },
        responses: ["accept", "pass"],
      }).success,
    ).toBe(false);
  });

  it("answers a Decision with decisionId and a stay/leave response", () => {
    expect(
      commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "decision-12-1",
        response: "leave",
      }).success,
    ).toBe(true);

    expect(
      commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "decision-12-1",
        response: "stay",
      }).success,
    ).toBe(true);

    expect(
      commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "decision-12-1",
        response: "dance",
      }).success,
    ).toBe(false);

    expect(
      commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerDecision",
        decisionId: "",
        response: "stay",
      }).success,
    ).toBe(false);
  });

  it("answers a v2.1 Decision with accept or pass and carries the matching answer", () => {
    const accept = {
      expectedVersion: 12,
      type: "answerDecision" as const,
      decisionId: "choice-2-0-1",
      response: "accept" as const,
      answer: { seat: 1, cardId: "card.heal", cardIds: ["card.armor-plating"], amount: 2 },
    };
    expect(commandSchema.parse(accept)).toEqual(accept);

    const pass = {
      expectedVersion: 12,
      type: "answerDecision" as const,
      decisionId: "extra-2-0-3",
      response: "pass" as const,
    };
    expect(commandSchema.parse(pass)).toEqual(pass);

    expect(commandSchema.safeParse({ ...accept, answer: { seat: 99 } }).success).toBe(false);
  });

  it("activates an owned Keep with the choice payload the card needs", () => {
    const healingRay = {
      expectedVersion: 4,
      type: "activate" as const,
      cardId: "card.healing-ray",
      targetSeat: 1,
      amount: 3,
    };
    expect(commandSchema.parse(healingRay)).toEqual(healingRay);

    const plotTwist = {
      expectedVersion: 4,
      type: "activate" as const,
      cardId: "card.plot-twist",
      dieIndex: 2,
      face: "smash" as const,
    };
    expect(commandSchema.parse(plotTwist)).toEqual(plotTwist);

    const parasitic = {
      expectedVersion: 4,
      type: "activate" as const,
      cardId: "card.parasitic-tentacles",
      targetSeat: 1,
      keepCardId: "card.armor-plating",
    };
    expect(commandSchema.parse(parasitic)).toEqual(parasitic);

    const madeInALab = {
      expectedVersion: 4,
      type: "activate" as const,
      cardId: "card.made-in-a-lab",
      buy: true,
    };
    expect(commandSchema.parse(madeInALab)).toEqual(madeInALab);

    expect(commandSchema.safeParse({ ...healingRay, targetSeat: 99 }).success).toBe(false);
    expect(commandSchema.safeParse({ ...healingRay, amount: -1 }).success).toBe(false);
    expect(commandSchema.safeParse({ ...plotTwist, face: "star" }).success).toBe(false);
  });

  it("carries the optional Battery Monster Energy load on buy", () => {
    const bare = { expectedVersion: 3, type: "buy" as const, slot: 1 as const };
    const loaded = { ...bare, energy: 2 };

    expect(commandSchema.parse(bare)).toEqual(bare);
    expect(commandSchema.parse(loaded)).toEqual(loaded);
    expect(commandSchema.safeParse({ ...bare, energy: -1 }).success).toBe(false);
  });

  it("shares the join close codes", () => {
    expect(CLOSE_CODES).toEqual({
      unknown_room: { code: 4404, reason: "unknown_room" },
      token_revoked: { code: 4403, reason: "token_revoked" },
      room_full: { code: 4409, reason: "room_full" },
      game_in_progress: { code: 4410, reason: "game_in_progress" },
    });
    expect(closeReasonForCode(4409)).toBe("room_full");
  });

  it("removed answerPrompt in favour of answerDecision", () => {
    expect(
      commandSchema.safeParse({
        expectedVersion: 12,
        type: "answerPrompt",
        promptId: "prompt-1",
        choice: "stay",
      }).success,
    ).toBe(false);
  });

  it("carries stale_version with the current Snapshot so a stale Command mutates nothing", () => {
    expect(
      serverMessageSchema.safeParse({
        type: "error",
        code: "stale_version",
        message: "stale",
        snapshot,
      }).success,
    ).toBe(true);
    expect(errorCodeSchema.safeParse("stale_version").success).toBe(true);
    expect(errorCodeSchema.safeParse("unknown_decision").success).toBe(true);
    expect(errorCodeSchema.safeParse("unknown_prompt").success).toBe(false);
  });
});

describe("personalization and redaction", () => {
  it("keeps `you` as the only personalized block and nests hidden knowledge in you.private", () => {
    const viewerA = snapshotSchema.parse(snapshot);
    const viewerB = snapshotSchema.parse({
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
    expect(gameViewSchema.safeParse({ ...snapshot.game, private: {} }).success).toBe(true);
    expect(gameViewSchema.parse({ ...snapshot.game, private: {} })).not.toHaveProperty("private");
    expect(roomViewSchema.parse({ ...snapshot.room, private: {} })).not.toHaveProperty("private");
  });

  it("requires you.private even when the Operator has seen no hidden cards", () => {
    const you = {
      seat: 0,
      isHost: true,
      isYourTurn: true,
      canAnswerDecision: false,
    };
    expect(youViewSchema.safeParse(you).success).toBe(false);
    expect(youViewSchema.safeParse({ ...you, private: {} }).success).toBe(false);
    expect(youViewSchema.safeParse({ ...you, private: { peekedCardIds: [] } }).success).toBe(true);
  });

  it("has no place for deck order and exposes only public tokens", () => {
    expect(Object.keys(snapshotSchema.shape).sort()).toEqual([
      "contentPack",
      "game",
      "room",
      "serverTime",
      "version",
      "you",
    ]);
    expect(Object.keys(gameViewSchema.shape)).not.toContain("deck");
    expect(Object.keys(gameViewSchema.shape)).toEqual(
      expect.arrayContaining(["extraTurns", "shields"]),
    );
    expect(Object.keys(snapshotSchema.shape)).not.toContain("tokens");

    const stripped = snapshotSchema.parse({
      ...snapshot,
      tokens: ["secret"],
      game: {
        ...snapshot.game,
        deck: ["card.heal", "card.tanks"],
        tokens: ["secret"],
        monsters: snapshot.game.monsters.map((monster) => ({
          ...monster,
          tokens: { poison: 1, shrink: 2, smoke: 3 },
        })),
      },
    });
    expect(stripped).not.toHaveProperty("tokens");
    const game = stripped.game as Record<string, unknown>;
    expect(game).not.toHaveProperty("deck");
    expect(game).not.toHaveProperty("tokens");
    // Counters ride on each Monster; they are public table state.
    expect(stripped.game?.monsters[0]?.tokens).toEqual({ poison: 1, shrink: 2, smoke: 3 });
  });

  it("accepts the pack id the Room was created with, not only base-v2", () => {
    expect(snapshotSchema.safeParse({ ...snapshot, contentPack: "fixture-v1" }).success).toBe(true);
    expect(snapshotSchema.safeParse({ ...snapshot, contentPack: "" }).success).toBe(false);
  });
});
