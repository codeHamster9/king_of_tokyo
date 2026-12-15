import { BASE_V1 } from "@kot/content";
import type { GameState } from "@kot/engine";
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
    contentPack: BASE_V1.id,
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
    prompt: { id: "yield-2-1", seat: 1, kind: "yield", attack: 3, wounds: 2 },
    shop: ["card.heal", null, "card.tanks"],
    deck: SECRET_DECK,
    discard: ["card.fire-blast"],
    result: null,
    eliminations: [],
  };
  room.game = game;
  room.promptDeadline = "2026-11-30T12:00:30.000Z";
  room.seats[1].sockets.add({ send: () => {}, close: () => {} });
  room.seats[1].token = "tok_two";
  return room;
}

function options() {
  return { contentPack: BASE_V1.id, pack: BASE_V1 };
}

describe("snapshot projection", () => {
  it("copies the public Game and omits the deck and tokens", () => {
    const room = roomWithGame();
    const snapshot = buildSnapshot(room, 0, NOW, options());
    const serialized = JSON.stringify(snapshot);

    expect(snapshot.game?.deckCount).toBe(SECRET_DECK.length);
    expect(serialized).not.toContain("secret-card-a");
    expect(serialized).not.toContain(SECRET_TOKEN);
    expect(serialized).not.toContain("tok_two");
    expect(serialized).not.toMatch(/"deck"/);
    expect(snapshot.game?.shop).toEqual(["card.heal", null, "card.tanks"]);
    expect(snapshot.room.code).toBe("ABC123");
    expect(snapshot.contentPack).toBe("base-v1");
  });

  it("carries the acting Seat's display values and the Prompt's Attack and Wounds", () => {
    const room = roomWithGame();
    // Seat 0 has Armor Plating only, so its Shop costs are the printed costs.
    room.game = {
      ...room.game,
      shop: ["card.heal", null, "card.tanks"],
      turn: { seat: 0, number: 2 },
    } as GameState;
    const snapshot = buildSnapshot(room, 0, NOW, options());

    expect(snapshot.game?.diceCount).toBe(6);
    expect(snapshot.game?.throwsPerTurn).toBe(3);
    expect(snapshot.game?.shopCosts).toEqual([3, null, 4]);
    expect(snapshot.game?.prompt?.attack).toBe(3);
    expect(snapshot.game?.prompt?.wounds).toBe(2);
  });

  it("personalizes only `you`", () => {
    const room = roomWithGame();
    const first = buildSnapshot(room, 0, NOW, options());
    const second = buildSnapshot(room, 1, NOW, options());

    expect(first.you).toEqual({
      seat: 0,
      isHost: true,
      isYourTurn: true,
      canAnswerPrompt: false,
    });
    expect(second.you).toEqual({
      seat: 1,
      isHost: false,
      isYourTurn: false,
      canAnswerPrompt: true,
    });
    expect({ ...first, you: null }).toEqual({ ...second, you: null });
  });

  it("shows connected per Seat and a null Game in the lobby", () => {
    const room = createRoom("ABC123", SECRET_TOKEN, NOW);
    const snapshot = buildSnapshot(room, 0, NOW, options());

    expect(snapshot.game).toBeNull();
    expect(snapshot.room.phase).toBe("lobby");
    expect(snapshot.room.seats).toHaveLength(4);
    expect(snapshot.room.seats[0]).toEqual({
      seat: 0,
      occupied: true,
      monsterId: null,
      ready: false,
      connected: false,
    });
    expect(snapshot.room.seats[1]?.occupied).toBe(false);
  });

  it("stamps the prompt deadline in ISO form", () => {
    const room = roomWithGame();
    const snapshot = buildSnapshot(room, 0, NOW, options());
    expect(snapshot.serverTime).toBe("2026-11-30T12:00:00.000Z");
    expect(snapshot.game?.prompt?.deadline).toBe("2026-11-30T12:00:30.000Z");
  });

  it("falls back to serverTime rather than re-deriving the Yield policy", () => {
    const room = roomWithGame();
    room.promptDeadline = null;
    const snapshot = buildSnapshot(room, 0, NOW, options());
    expect(snapshot.game?.prompt?.deadline).toBe(snapshot.serverTime);
  });
});
