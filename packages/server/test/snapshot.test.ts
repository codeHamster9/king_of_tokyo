import { BASE_V2 } from "@kot/content";
import type { GameState, PendingDecision } from "@kot/engine";
import { snapshotSchema } from "@kot/protocol";
import { describe, expect, it } from "vitest";
import { createEmptySeat, createRoom, type Room } from "../src/rooms.js";
import { buildSnapshot } from "../src/snapshot.js";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const SECRET_TOKEN = "tok_super_secret_value";
const SECRET_DECK = ["secret-card-a", "secret-card-b", "secret-card-c"];

function roomWithGame(): Room {
  const room = createRoom("ABC123", SECRET_TOKEN, NOW);
  room.seats[1] = { ...createEmptySeat(), token: "tok_two", monsterId: "kraken" };
  room.phase = "playing";
  room.gameNumber = 1;
  const game: GameState = {
    contentPack: BASE_V2.id,
    monsters: [
      {
        seat: 0,
        monsterId: "alienoid",
        life: 8,
        maxLife: 10,
        vp: 3,
        energy: 2,
        place: "city",
        keeps: ["card.armor-plating"],
        eliminated: false,
      },
      {
        seat: 1,
        monsterId: "kraken",
        life: 10,
        maxLife: 10,
        vp: 1,
        energy: 4,
        place: "outside",
        keeps: [],
        eliminated: false,
      },
    ],
    firstSeat: 0,
    turn: { seat: 0, number: 2 },
    phase: "awaitingYield",
    dice: ["1", "energy", "smash"],
    rollsUsed: 2,
    prompt: {
      id: "yield-2-1",
      seat: 1,
      kind: "yield",
      attack: 3,
      wounds: 2,
    },
    decisions: [
      {
        id: "yield-2-1",
        seat: 1,
        kind: "yield",
        attack: 3,
        wounds: 2,
        place: "city",
      },
    ],
    yieldLeaves: [],
    yieldVacated: [],
    shop: ["card.heal", null, "card.tanks"],
    deck: SECRET_DECK,
    discard: ["card.fire-blast"],
    result: null,
    eliminations: [],
  };
  room.game = game;
  room.decisionDeadlines.set("yield-2-1", "2026-11-30T12:00:30.000Z");
  room.seats[1].sockets.add({ send: () => {}, close: () => {} });
  room.seats[1].token = "tok_two";
  return room;
}

function options() {
  return { pack: BASE_V2 };
}

describe("snapshot projection v2", () => {
  it("copies the public Game and omits the deck and private data outside `you`", () => {
    const room = roomWithGame();
    const snapshot = buildSnapshot(room, 0, NOW, options());
    const serialized = JSON.stringify(snapshot);

    expect(snapshot.game?.deckCount).toBe(SECRET_DECK.length);
    expect(serialized).not.toContain("secret-card-a");
    expect(serialized).not.toContain(SECRET_TOKEN);
    expect(serialized).not.toContain("tok_two");
    expect(serialized).not.toMatch(/"deck"/);
    expect(serialized).not.toMatch(/"prompt"/);
    expect(snapshot.game?.shop).toEqual(["card.heal", null, "card.tanks"]);
    expect(snapshot.room.code).toBe("ABC123");
    expect(snapshot.contentPack).toBe("base-v2");
    expect(snapshot.room.seats).toHaveLength(6);
  });

  it("carries the Game's own content pack id rather than a constant", () => {
    const room = roomWithGame();
    room.game = { ...room.game, contentPack: "fixture-v1" } as GameState;

    const snapshot = buildSnapshot(room, 0, NOW, options());

    expect(snapshot.contentPack).toBe("fixture-v1");
    expect(snapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it("always parses against the v2 Snapshot schema", () => {
    const playing = buildSnapshot(roomWithGame(), 0, NOW, options());
    const lobby = buildSnapshot(createRoom("ABC123", SECRET_TOKEN, NOW), 0, NOW, options());

    expect(snapshotSchema.safeParse(playing).success).toBe(true);
    expect(snapshotSchema.safeParse(lobby).success).toBe(true);
  });

  it("carries the acting Seat's display values and the Decision payload and deadline", () => {
    const room = roomWithGame();
    room.game = {
      ...room.game,
      shop: ["card.heal", null, "card.tanks"],
      turn: { seat: 0, number: 2 },
    } as GameState;
    const snapshot = buildSnapshot(room, 0, NOW, options());

    expect(snapshot.game?.diceCount).toBe(6);
    expect(snapshot.game?.throwsPerTurn).toBe(3);
    expect(snapshot.game?.shopCosts).toEqual([3, null, 4]);
    expect(snapshot.game?.decisions).toEqual([
      {
        id: "yield-2-1",
        seat: 1,
        kind: "yield",
        deadline: "2026-11-30T12:00:30.000Z",
        payload: { attack: 3, wounds: 2, place: "city" },
        responses: ["stay", "leave"],
      },
    ]);
  });

  it("personalizes only `you` and nests hidden knowledge in `you.private`", () => {
    const room = roomWithGame();
    const first = buildSnapshot(room, 0, NOW, options());
    const second = buildSnapshot(room, 1, NOW, options());

    expect(first.you).toEqual({
      seat: 0,
      isHost: true,
      isYourTurn: true,
      canAnswerDecision: false,
      private: { peekedCardIds: [] },
    });
    expect(second.you).toEqual({
      seat: 1,
      isHost: false,
      isYourTurn: false,
      canAnswerDecision: true,
      private: { peekedCardIds: [] },
    });
    expect({ ...first, you: null }).toEqual({ ...second, you: null });
    expect(first.room).not.toHaveProperty("private");
    expect(first.game).not.toHaveProperty("private");
  });

  it("shows connected per Seat and a null Game in the lobby", () => {
    const room = createRoom("ABC123", SECRET_TOKEN, NOW);
    const snapshot = buildSnapshot(room, 0, NOW, options());

    expect(snapshot.game).toBeNull();
    expect(snapshot.room.phase).toBe("lobby");
    expect(snapshot.room.seats).toHaveLength(6);
    expect(snapshot.room.seats[0]).toEqual({
      seat: 0,
      occupied: true,
      monsterId: null,
      ready: false,
      connected: false,
    });
    expect(snapshot.room.seats[1]?.occupied).toBe(false);
  });

  it("stamps the server time and the policy-owned Decision deadline", () => {
    const room = roomWithGame();
    const snapshot = buildSnapshot(room, 0, NOW, options());
    expect(snapshot.serverTime).toBe("2026-11-30T12:00:00.000Z");
    expect(snapshot.game?.decisions[0]?.deadline).toBe("2026-11-30T12:00:30.000Z");
  });

  it("falls back to serverTime rather than re-deriving the 30 s rule", () => {
    const room = roomWithGame();
    room.decisionDeadlines.clear();
    const snapshot = buildSnapshot(room, 0, NOW, options());
    expect(snapshot.game?.decisions[0]?.deadline).toBe(snapshot.serverTime);
  });

  it("projects yield and v2.1 pending Decisions together, each with its own deadline", () => {
    const room = roomWithGame();
    const pending: PendingDecision = {
      id: "extra-2-0-3",
      seat: 0,
      kind: "extraTurn",
      payload: { source: 0, dicePenalty: 1, cardId: "card.freeze-time" },
      responses: ["accept", "pass"],
      default: "pass",
    };
    room.game = { ...room.game, pendingDecisions: [pending] } as GameState;
    room.decisionDeadlines.set("extra-2-0-3", "2026-11-30T12:00:15.000Z");

    const snapshot = buildSnapshot(room, 1, NOW, options());

    expect(snapshot.game?.decisions).toEqual([
      {
        id: "yield-2-1",
        seat: 1,
        kind: "yield",
        deadline: "2026-11-30T12:00:30.000Z",
        payload: { attack: 3, wounds: 2, place: "city" },
        responses: ["stay", "leave"],
      },
      {
        id: "extra-2-0-3",
        seat: 0,
        kind: "extraTurn",
        deadline: "2026-11-30T12:00:15.000Z",
        payload: { source: 0, dicePenalty: 1, cardId: "card.freeze-time" },
        responses: ["accept", "pass"],
      },
    ]);
    expect(snapshot.game?.decisions[1]?.deadline).not.toBe(snapshot.game?.decisions[0]?.deadline);
    expect(snapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it("shows a peek only to the Operator who owns it", () => {
    const room = roomWithGame();
    room.game = {
      ...room.game,
      peeked: { seat: 0, cardId: "card.top-secret" },
    } as GameState;

    const owner = buildSnapshot(room, 0, NOW, options());
    const other = buildSnapshot(room, 1, NOW, options());

    expect(owner.you.private.peekedCardIds).toEqual(["card.top-secret"]);
    expect(other.you.private.peekedCardIds).toEqual([]);
    expect(JSON.stringify(other)).not.toContain("card.top-secret");
    // The owner sees it only inside `you.private`, never in the public Game.
    expect(JSON.stringify(owner)).toContain("card.top-secret");
    expect(JSON.stringify(owner.game)).not.toContain("card.top-secret");
  });

  it("exposes tokens and a Mimic copy as public table state but never the deck order", () => {
    const room = roomWithGame();
    const game = room.game;
    if (game === null) {
      throw new Error("expected a Game");
    }
    room.game = {
      ...game,
      monsters: game.monsters.map((monster) =>
        monster.seat === 0
          ? {
              ...monster,
              tokens: { poison: 1, shrink: 2, smoke: 3 },
              mimic: { cardId: "card.armor-plating", seat: 1 },
            }
          : monster,
      ),
    } as GameState;

    const snapshot = buildSnapshot(room, 1, NOW, options());
    const serialized = JSON.stringify(snapshot);

    expect(snapshot.game?.monsters[0]?.tokens).toEqual({ poison: 1, shrink: 2, smoke: 3 });
    expect(snapshot.game?.monsters[0]?.mimic).toEqual({
      cardId: "card.armor-plating",
      seat: 1,
    });
    expect(serialized).toContain("poison");
    expect(serialized).not.toContain("secret-card-a");
    expect(serialized).not.toMatch(/"deck"/);
  });

  it("exposes queued extra turns, the Turn's dice penalty, and Shields", () => {
    const room = roomWithGame();
    const game = room.game;
    if (game === null) {
      throw new Error("expected a Game");
    }
    room.game = {
      ...game,
      turn: { seat: 0, number: 2, dicePenalty: 1 },
      extraTurns: [{ seat: 0, dicePenalty: 2 }],
      shields: [0],
    } as GameState;

    const snapshot = buildSnapshot(room, 0, NOW, options());

    expect(snapshot.game?.turn.dicePenalty).toBe(1);
    expect(snapshot.game?.extraTurns).toEqual([{ seat: 0, dicePenalty: 2 }]);
    expect(snapshot.game?.shields).toEqual([0]);
    expect(snapshotSchema.safeParse(snapshot).success).toBe(true);
  });
});
