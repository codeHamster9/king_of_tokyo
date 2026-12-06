import { afterEach, describe, expect, it } from "vitest";
import type { TestClient, TestServer } from "./ws-helpers.js";
import {
  act,
  clientForTurn,
  connect,
  connectExpectingClose,
  createRoom,
  expectSilence,
  sessionCookie,
  startGame,
  startServer,
  startTwoPlayerGame,
} from "./ws-helpers.js";

let server: TestServer | null = null;

function latest(client: TestClient) {
  const snapshot = client.snapshot;
  if (snapshot === null) {
    throw new Error("client has no Snapshot");
  }
  return snapshot;
}

afterEach(async () => {
  if (server !== null) {
    await server.app.close();
    server = null;
  }
});

async function withRoom(options: Parameters<typeof startServer>[0] = {}) {
  server = await startServer(options);
  const room = await createRoom(server.app);
  return { app: server.app, port: server.port, room };
}

describe("WebSocket join and broadcast", () => {
  it("sends a full v2 Snapshot to every connected Operator with a per-Seat `you`", async () => {
    const { port, room } = await withRoom();

    const host = await connect(port, room.code, sessionCookie(room.token));
    const hostInitial = host.snapshot;
    expect(hostInitial?.version).toBe(1);
    expect(hostInitial?.contentPack).toBe("base-v2");
    expect(hostInitial?.room.seats).toHaveLength(6);
    expect(hostInitial?.you).toEqual({
      seat: 0,
      isHost: true,
      isYourTurn: false,
      canAnswerDecision: false,
      private: { peekedCardIds: [] },
    });
    expect(hostInitial?.room.seats[0]).toMatchObject({ occupied: true, connected: true });

    const guest = await connect(port, room.code);
    expect(guest.token).not.toBeNull();

    const guestInitial = latest(guest);
    const hostBroadcast = await host.nextSnapshot();

    expect(guestInitial.version).toBe(2);
    expect(hostBroadcast.version).toBe(2);
    expect(hostBroadcast.you.seat).toBe(0);
    expect(guestInitial.you.seat).toBe(1);
    expect(guestInitial.you.isHost).toBe(false);

    expect({ ...hostBroadcast, you: null }).toEqual({ ...guestInitial, you: null });
  });

  it("reconnects an existing token without creating a new Seat", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    host.close();
    await host.closed;

    const again = await connect(port, room.code, sessionCookie(room.token));
    const snapshot = latest(again);
    expect(snapshot.you.seat).toBe(0);
    expect(snapshot.room.seats.filter((seat) => seat.occupied)).toHaveLength(1);
  });
});

describe("six-Seat Rooms", () => {
  it("starts a Game with two Seats", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await startTwoPlayerGame(host, guest);

    const snapshot = latest(host);
    expect(snapshot.game?.monsters).toHaveLength(2);
    expect(snapshot.room.seats).toHaveLength(6);
    expect(snapshot.room.phase).toBe("playing");
  });

  it("joins, claims, readies, and starts a Game with all six Seats", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guests = [];
    for (let index = 0; index < 5; index += 1) {
      guests.push(await connect(port, room.code));
    }

    const started = await startGame(host, guests);
    expect(started.room.phase).toBe("playing");
    expect(started.room.seats.filter((seat) => seat.occupied)).toHaveLength(6);
    expect(started.room.seats.map((seat) => seat.monsterId)).toEqual([
      "alienoid",
      "cyber-bunny",
      "gigazaur",
      "kraken",
      "meka-dragon",
      "the-king",
    ]);
    expect(started.game?.monsters).toHaveLength(6);
    expect(started.room.seats.every((seat) => seat.ready)).toBe(true);
  });

  it("does not start with fewer than two Operators", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));

    await act(host, [], { type: "claimMonster", monsterId: "alienoid" });
    await act(host, [], { type: "setReady", ready: true });
    host.send({ type: "startGame", expectedVersion: latest(host).version });
    expect((await host.nextError()).code).toBe("illegal_phase");
    expect(latest(host).room.phase).toBe("lobby");
  });
});

describe("version checks", () => {
  it("round-trips roll, commitRoll, a Decision answer, and endTurn through the engine", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await startTwoPlayerGame(host, guest);

    let snapshot = latest(host);
    let turn = clientForTurn(snapshot, host, guest);
    let other = turn === host ? guest : host;

    snapshot = await act(turn, [other], { type: "roll", reroll: [] });
    expect(snapshot.game?.rollsUsed).toBe(1);
    expect(snapshot.game?.dice.length).toBeGreaterThanOrEqual(6);

    snapshot = await act(turn, [other], { type: "commitRoll" });
    expect(snapshot.game?.phase).not.toBe("awaitingRoll");

    if (snapshot.game?.phase === "awaitingYield") {
      for (const decision of [...(snapshot.game.decisions ?? [])]) {
        const defender = decision.seat === 0 ? host : guest;
        other = defender === host ? guest : host;
        snapshot = await act(defender, [other], {
          type: "answerDecision",
          decisionId: decision.id,
          response: "stay",
        });
      }
    }
    expect(snapshot.game?.phase).toBe("buying");
    expect(snapshot.game?.decisions).toEqual([]);

    turn = clientForTurn(snapshot, host, guest);
    other = turn === host ? guest : host;
    const actingSeat = snapshot.game?.turn.seat;
    snapshot = await act(turn, [other], { type: "endTurn" });
    expect(snapshot.game?.turn.seat).not.toBe(actingSeat);
    expect(snapshot.game?.rollsUsed).toBe(0);
    expect(snapshot.game?.dice).toEqual([]);
  });

  it("answers a stale expectedVersion with stale_version and the current Snapshot, without mutating", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await startTwoPlayerGame(host, guest);

    const turn = clientForTurn(host.snapshot, host, guest);
    const other = turn === host ? guest : host;
    const staleVersion = turn.snapshot?.version ?? 0;

    const rolled = await act(turn, [other], { type: "roll", reroll: [] });
    expect(rolled.game?.dice.length).toBeGreaterThanOrEqual(6);

    turn.send({ type: "roll", reroll: [], expectedVersion: staleVersion });
    const error = await turn.nextError();
    expect(error.code).toBe("stale_version");
    expect(error.snapshot?.version).toBe(rolled.version);
    expect(error.snapshot?.game?.dice).toEqual(rolled.game?.dice);

    await expectSilence(other);
    expect(turn.snapshot?.version).toBe(rolled.version);
  });

  it("applies a double-clicked Command once and answers the second as stale", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await startTwoPlayerGame(host, guest);

    const turn = clientForTurn(host.snapshot, host, guest);
    const other = turn === host ? guest : host;
    const command = {
      type: "roll" as const,
      reroll: [],
      expectedVersion: turn.snapshot?.version ?? 0,
    };

    turn.send(command);
    turn.send(command);

    const accepted = await turn.nextSnapshot();
    const duplicate = await turn.nextError();
    expect(accepted.game?.rollsUsed).toBe(1);
    expect(duplicate.code).toBe("stale_version");
    expect(duplicate.snapshot?.version).toBe(accepted.version);

    await other.nextSnapshot();
    await expectSilence(other);
  });
});

describe("authorization", () => {
  it("rejects a Command from the wrong Seat without bumping the version", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await startTwoPlayerGame(host, guest);

    const turn = clientForTurn(host.snapshot, host, guest);
    const other = turn === host ? guest : host;
    const before = other.snapshot?.version;

    other.send({ type: "roll", reroll: [], expectedVersion: before ?? 0 });
    const error = await other.nextError();
    expect(error.code).toBe("not_your_turn");
    expect(other.snapshot?.version).toBe(before);

    await expectSilence(turn);
  });

  it("rejects a Game Command in the wrong phase", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await startTwoPlayerGame(host, guest);

    const turn = clientForTurn(host.snapshot, host, guest);
    const other = turn === host ? guest : host;
    const version = turn.snapshot?.version ?? 0;

    turn.send({ type: "buy", slot: 0, expectedVersion: version });
    const buyError = await turn.nextError();
    expect(buyError.code).toBe("illegal_phase");

    turn.send({ type: "commitRoll", expectedVersion: version });
    const commitError = await turn.nextError();
    expect(commitError.code).toBe("illegal_roll");
    expect(turn.snapshot?.version).toBe(version);

    await expectSilence(other);
  });

  it("keeps startGame and kick Host-only in the lobby", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await host.waitForVersion(latest(guest).version);

    guest.send({ type: "startGame", expectedVersion: guest.snapshot?.version ?? 0 });
    expect((await guest.nextError()).code).toBe("not_host");

    guest.send({ type: "kick", seat: 0, expectedVersion: guest.snapshot?.version ?? 0 });
    expect((await guest.nextError()).code).toBe("not_host");

    await expectSilence(host);
  });
});

describe("redaction", () => {
  it("never sends the deck order, any token, or private data outside `you`", async () => {
    const tokens = ["HOST_SECRET_TOKEN", "GUEST_SECRET_TOKEN"];
    const { port, room } = await withRoom({ tokenFactory: () => tokens.shift() ?? "FALLBACK" });
    expect(room.token).toBe("HOST_SECRET_TOKEN");

    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    expect(guest.token).toBe("GUEST_SECRET_TOKEN");
    await startTwoPlayerGame(host, guest);

    const turn = clientForTurn(host.snapshot, host, guest);
    const other = turn === host ? guest : host;
    await act(turn, [other], { type: "roll", reroll: [] });

    const frames = [...host.raw, ...guest.raw];
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(frame).not.toContain("HOST_SECRET_TOKEN");
      expect(frame).not.toContain("GUEST_SECRET_TOKEN");
      expect(frame).not.toMatch(/"deck"\s*:/);
      expect(frame).not.toMatch(/"peekedCardIds"\s*:\s*\[[^\]]/);
    }

    const snapshot = latest(host);
    expect(snapshot.game?.deckCount).toBe(63);
    expect(snapshot.game?.shop).toHaveLength(3);
    expect(snapshot.you.private).toEqual({ peekedCardIds: [] });
    expect(snapshot.room).not.toHaveProperty("private");
    expect(snapshot.game).not.toHaveProperty("private");
  });
});

describe("join rejections", () => {
  it("does not mint a Seat on a plain HTTP GET to the socket path", async () => {
    const { app, port, room } = await withRoom();
    const response = await app.inject({ method: "GET", url: `/r/${room.code}/ws` });
    expect(response.statusCode).toBe(404);

    const host = await connect(port, room.code, sessionCookie(room.token));
    expect(latest(host).you.seat).toBe(0);
    const guest = await connect(port, room.code);
    expect(latest(guest).you.seat).toBe(1);
  });

  it("rejects an unknown Room at the handshake", async () => {
    server = await startServer();
    const close = await connectExpectingClose(server.port, "ZZZZZZ");
    expect(close).toEqual({ code: 4404, reason: "unknown_room" });
  });

  it("rejects a seventh Operator when all six Seats are taken", async () => {
    const { port, room } = await withRoom();
    await connect(port, room.code, sessionCookie(room.token));
    for (let index = 0; index < 5; index += 1) {
      await connect(port, room.code);
    }

    const close = await connectExpectingClose(port, room.code);
    expect(close).toEqual({ code: 4409, reason: "room_full" });

    const reconnect = await connect(port, room.code, sessionCookie(room.token));
    expect(latest(reconnect).you.seat).toBe(0);
  });

  it("rejects a new Operator while a Game is running", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await startTwoPlayerGame(host, guest);

    const close = await connectExpectingClose(port, room.code);
    expect(close).toEqual({ code: 4410, reason: "game_in_progress" });
  });
});

describe("kick", () => {
  it("frees the Seat, closes the socket, and revokes the token", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));
    const guest = await connect(port, room.code);
    await host.waitForVersion(latest(guest).version);

    const kickedToken = guest.token;
    await act(host, [], { type: "kick", seat: 1 });

    expect(await guest.closed).toEqual({ code: 4403, reason: "token_revoked" });
    expect(host.snapshot?.room.seats[1]).toMatchObject({ occupied: false, monsterId: null });

    const close = await connectExpectingClose(port, room.code, sessionCookie(kickedToken));
    expect(close).toEqual({ code: 4403, reason: "token_revoked" });
  });
});

describe("seeded RNG", () => {
  it("replays the same opening when the server is given an rngSeed", async () => {
    const openings: Array<{
      firstSeat: number | undefined;
      shop: readonly (string | null)[] | undefined;
    }> = [];
    for (let run = 0; run < 2; run += 1) {
      server = await startServer({ rngSeed: 967 });
      const room = await createRoom(server.app);
      const host = await connect(server.port, room.code, sessionCookie(room.token));
      const guest = await connect(server.port, room.code);
      await startTwoPlayerGame(host, guest);
      const game = latest(host).game;
      openings.push({ firstSeat: game?.firstSeat, shop: game?.shop });
      host.close();
      guest.close();
      await server.app.close();
      server = null;
    }

    expect(openings[0]).toEqual(openings[1]);
    expect(openings[0]?.shop).toHaveLength(3);
  });
});

describe("frame validation", () => {
  it("answers malformed JSON and malformed Commands with unknown_command", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));

    host.ws.send("not json");
    expect((await host.nextError()).code).toBe("unknown_command");

    host.ws.send(JSON.stringify({ type: "dance", expectedVersion: 1 }));
    expect((await host.nextError()).code).toBe("unknown_command");
    expect(host.snapshot?.version).toBe(1);
  });

  it("rejects the removed v1 answerPrompt Command", async () => {
    const { port, room } = await withRoom();
    const host = await connect(port, room.code, sessionCookie(room.token));

    host.ws.send(
      JSON.stringify({
        type: "answerPrompt",
        promptId: "yield-1-1",
        choice: "stay",
        expectedVersion: latest(host).version,
      }),
    );
    expect((await host.nextError()).code).toBe("unknown_command");
  });
});
