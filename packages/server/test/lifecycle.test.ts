import { BASE_V1 } from "@kot/content";
import type { Rng } from "@kot/engine";
import type { Command, ServerMessage, Snapshot } from "@kot/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type HubOptions, RoomHub } from "../src/hub.js";
import type { Room, SocketLike } from "../src/rooms.js";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");

class FakeSocket implements SocketLike {
  readonly frames: string[] = [];
  closed: { code: number | undefined; reason: string | undefined } | null = null;

  send(data: string): void {
    this.frames.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closed = { code, reason };
  }

  messages(): ServerMessage[] {
    return this.frames.map((frame) => JSON.parse(frame) as ServerMessage);
  }

  snapshots(): Snapshot[] {
    return this.messages().flatMap((message) =>
      message.type === "snapshot" ? [message.snapshot] : [],
    );
  }

  latest(): Snapshot {
    const snapshots = this.snapshots();
    const snapshot = snapshots[snapshots.length - 1];
    if (snapshot === undefined) {
      throw new Error("socket has no Snapshot");
    }
    return snapshot;
  }
}

interface SeatClient {
  readonly socket: FakeSocket;
  readonly seat: number;
  readonly token: string;
}

/**
 * The first `BASE_V1.cards.length` RNG calls set up the Game: one first Seat
 * plus the shuffle. Every later call is a die face, all Smashes.
 */
function promptRng(): Rng {
  let calls = 0;
  return {
    nextInt(maxExclusive: number) {
      calls += 1;
      if (calls <= BASE_V1.cards.length) {
        return 0;
      }
      return Math.min(5, maxExclusive - 1);
    },
  };
}

/**
 * Two Games in the same Room: the first createGame picks Seat 0, the second
 * picks Seat 1. No dice are rolled, so createGame's call count is predictable.
 */
function rematchRng(): Rng {
  let calls = 0;
  return {
    nextInt(maxExclusive: number) {
      calls += 1;
      if (calls === 1) {
        return 0;
      }
      if (calls === BASE_V1.cards.length + 1) {
        return Math.min(1, maxExclusive - 1);
      }
      return 0;
    },
  };
}

function createHub(options: HubOptions = {}): RoomHub {
  return new RoomHub({
    contentPack: BASE_V1,
    rngFactory: () => promptRng(),
    now: () => Date.now(),
    ...options,
  });
}

function createRoom(hub: RoomHub): { room: Room; hostToken: string } {
  const created = hub.createRoom();
  if (created === null) {
    throw new Error("could not create a Room");
  }
  return { room: created.room, hostToken: created.token };
}

function connectSeat(hub: RoomHub, room: Room, token: string | null = null): SeatClient {
  const joined = hub.join(room.code, token);
  if (!joined.ok) {
    throw new Error(`join failed: ${joined.reason}`);
  }
  const socket = new FakeSocket();
  hub.attach(joined.plan, socket);
  return { socket, seat: joined.plan.seat, token: joined.plan.token };
}

function commandVersion(socket: FakeSocket): number {
  return socket.latest().version;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type CommandBody = DistributiveOmit<Command, "expectedVersion">;

function sendCommand(hub: RoomHub, client: SeatClient, command: CommandBody) {
  hub.handleFrame(
    client.socket,
    JSON.stringify({ ...command, expectedVersion: commandVersion(client.socket) }),
  );
}

function startTwoPlayerGame(hub: RoomHub, host: SeatClient, guest: SeatClient): void {
  sendCommand(hub, host, { type: "claimMonster", monsterId: "alienoid" });
  sendCommand(hub, guest, { type: "claimMonster", monsterId: "kraken" });
  sendCommand(hub, host, { type: "setReady", ready: true });
  sendCommand(hub, guest, { type: "setReady", ready: true });
  sendCommand(hub, host, { type: "startGame" });
}

/** Drives two quiet Turns until the guest attacks Tokyo and Seat 0 gets a Prompt. */
function reachYieldPrompt(hub: RoomHub, host: SeatClient, guest: SeatClient): void {
  expect(host.socket.latest().game?.turn.seat).toBe(0);
  sendCommand(hub, host, { type: "roll", reroll: [] });
  sendCommand(hub, host, { type: "commitRoll" });
  sendCommand(hub, host, { type: "endTurn" });
  expect(host.socket.latest().game?.turn.seat).toBe(1);
  sendCommand(hub, guest, { type: "roll", reroll: [] });
  sendCommand(hub, guest, { type: "commitRoll" });
  expect(host.socket.latest().game?.phase).toBe("awaitingYield");
  expect(host.socket.latest().game?.prompt?.seat).toBe(0);
}

let hub: RoomHub;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  hub = createHub();
});

afterEach(() => {
  hub.dispose();
  vi.useRealTimers();
});

describe("Yield clock", () => {
  it("defaults an unanswered Yield to stay after 30 s with one version bump and one broadcast", () => {
    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    const guest = connectSeat(hub, room);
    startTwoPlayerGame(hub, host, guest);
    reachYieldPrompt(hub, host, guest);

    const prompted = host.socket.latest();
    expect(prompted.game?.prompt?.deadline).toBeDefined();
    const deadline = Date.parse(prompted.game?.prompt?.deadline ?? "");
    expect(deadline - Date.parse(prompted.serverTime)).toBe(30_000);

    const version = room.version;
    const hostFrames = host.socket.frames.length;
    const guestFrames = guest.socket.frames.length;

    vi.advanceTimersByTime(29_999);
    expect(room.version).toBe(version);
    expect(host.socket.frames.length).toBe(hostFrames);

    vi.advanceTimersByTime(1);

    expect(room.version).toBe(version + 1);
    expect(room.game?.phase).toBe("buying");
    expect(room.game?.prompt).toBeNull();
    expect(room.promptDeadline).toBeNull();
    expect(host.socket.frames.length).toBe(hostFrames + 1);
    expect(guest.socket.frames.length).toBe(guestFrames + 1);
    expect(host.socket.latest().version).toBe(version + 1);
    expect(guest.socket.latest().version).toBe(version + 1);
    expect(host.socket.latest().game?.phase).toBe("buying");
  });

  it("cancels the timer when the Prompt is answered before the deadline", () => {
    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    const guest = connectSeat(hub, room);
    startTwoPlayerGame(hub, host, guest);
    reachYieldPrompt(hub, host, guest);

    const prompt = host.socket.latest().game?.prompt;
    expect(prompt).not.toBeUndefined();
    sendCommand(hub, host, {
      type: "answerPrompt",
      promptId: prompt?.id ?? "",
      choice: "stay",
    });

    const answeredVersion = room.version;
    const hostFrames = host.socket.frames.length;
    const guestFrames = guest.socket.frames.length;
    expect(room.game?.prompt).toBeNull();
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(30_000);

    expect(room.version).toBe(answeredVersion);
    expect(host.socket.frames.length).toBe(hostFrames);
    expect(guest.socket.frames.length).toBe(guestFrames);
  });
});

describe("Room isolation", () => {
  it("fires a Yield timeout only in the Room that owns it", () => {
    const first = createRoom(hub);
    const firstHost = connectSeat(hub, first.room, first.hostToken);
    const firstGuest = connectSeat(hub, first.room);
    startTwoPlayerGame(hub, firstHost, firstGuest);
    reachYieldPrompt(hub, firstHost, firstGuest);

    const second = createRoom(hub);
    const secondHost = connectSeat(hub, second.room, second.hostToken);
    const secondGuest = connectSeat(hub, second.room);
    startTwoPlayerGame(hub, secondHost, secondGuest);
    // The second Game stays in awaitingRoll: no Prompt, no clock.

    const firstVersion = first.room.version;
    const secondVersion = second.room.version;
    const secondHostFrames = secondHost.socket.frames.length;
    const secondGuestFrames = secondGuest.socket.frames.length;

    vi.advanceTimersByTime(30_000);

    expect(first.room.version).toBe(firstVersion + 1);
    expect(first.room.game?.prompt).toBeNull();
    expect(second.room.version).toBe(secondVersion);
    expect(secondHost.socket.frames.length).toBe(secondHostFrames);
    expect(secondGuest.socket.frames.length).toBe(secondGuestFrames);
  });
});

describe("Abandon clock", () => {
  it("removes the Operator after 60 s and crowns the last standing Monster", () => {
    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    const guest = connectSeat(hub, room);
    startTwoPlayerGame(hub, host, guest);

    hub.detach(host.socket);
    const detachedVersion = room.version;
    const guestFrames = guest.socket.frames.length;

    vi.advanceTimersByTime(59_999);
    expect(room.version).toBe(detachedVersion);
    expect(room.game).not.toBeNull();

    vi.advanceTimersByTime(1);

    expect(room.version).toBe(detachedVersion + 1);
    expect(room.phase).toBe("lobby");
    expect(room.game).toBeNull();
    expect(room.lastResult?.winnerSeat).toBe(1);
    expect(room.hostSeat).toBe(1);
    expect(room.seats[0]).toMatchObject({
      monsterId: null,
      token: null,
    });
    expect(room.seats[1]?.token).toBe(guest.token);
    expect(room.seats[1]?.monsterId).toBe("kraken");
    expect(room.seats.every((seat) => !seat.ready)).toBe(true);
    expect(room.revokedTokens.has(hostToken)).toBe(true);
    expect(guest.socket.frames.length).toBe(guestFrames + 1);
    expect(guest.socket.latest().room.seats[0]?.occupied).toBe(false);
    expect(guest.socket.latest().room.lastResult?.winnerSeat).toBe(1);
    expect(guest.socket.latest().room.hostSeat).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(hub.join(room.code, hostToken)).toEqual({ ok: false, reason: "token_revoked" });
  });

  it("passes Host clockwise past empty Seats and broadcasts once", () => {
    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    const seatOne = connectSeat(hub, room);
    const seatTwo = connectSeat(hub, room);
    expect(room.hostSeat).toBe(0);

    sendCommand(hub, host, { type: "kick", seat: 1 });
    expect(seatOne.socket.closed).toEqual({ code: 4403, reason: "token_revoked" });
    expect(room.seats[1]?.token).toBeNull();

    hub.detach(host.socket);
    const detachedVersion = room.version;
    const seatTwoFrames = seatTwo.socket.frames.length;

    vi.advanceTimersByTime(60_000);

    expect(room.version).toBe(detachedVersion + 1);
    expect(room.hostSeat).toBe(2);
    expect(room.seats[0]?.token).toBeNull();
    expect(room.seats[2]?.token).toBe(seatTwo.token);
    expect(room.revokedTokens.has(hostToken)).toBe(true);
    expect(seatTwo.socket.frames.length).toBe(seatTwoFrames + 1);
    expect(seatTwo.socket.latest().room.hostSeat).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels the Abandon when the Operator reconnects inside the grace", () => {
    const { room, hostToken } = createRoom(hub);
    connectSeat(hub, room, hostToken);
    const guest = connectSeat(hub, room);

    hub.detach(guest.socket);
    const detachedVersion = room.version;
    vi.advanceTimersByTime(30_000);

    const again = connectSeat(hub, room, guest.token);
    const snapshot = again.socket.latest();
    expect(again.seat).toBe(1);
    expect(snapshot.version).toBe(detachedVersion + 1);
    expect(snapshot.serverTime).toBeDefined();
    expect(snapshot.room.code).toBe(room.code);
    expect(snapshot.game).toBeNull();
    expect(snapshot.you.seat).toBe(1);
    expect(snapshot.room.seats[1]).toMatchObject({ occupied: true, connected: true });

    const reconnectedVersion = room.version;
    vi.advanceTimersByTime(30_000);

    expect(room.version).toBe(reconnectedVersion);
    expect(room.seats[1]?.token).toBe(guest.token);
    expect(room.revokedTokens.has(guest.token)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("destroys an empty Room after 10 minutes and leaves no timers behind", () => {
    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    hub.detach(host.socket);
    expect(vi.getTimerCount()).toBe(2);

    vi.advanceTimersByTime(600_000);

    expect(hub.rooms.has(room.code)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(hub.join(room.code, hostToken)).toEqual({ ok: false, reason: "unknown_room" });
  });

  it("rejects a join plan that outlived the empty Room", () => {
    const { room, hostToken } = createRoom(hub);
    const plan = hub.join(room.code, hostToken);
    if (!plan.ok) {
      throw new Error("join failed");
    }

    vi.advanceTimersByTime(600_000);
    expect(hub.rooms.has(room.code)).toBe(false);

    const socket = new FakeSocket();
    hub.attach(plan.plan, socket);
    expect(socket.closed).toEqual({ code: 4404, reason: "unknown_room" });
    expect(hub.rooms.has(room.code)).toBe(false);
  });

  it("clears every timer on dispose", () => {
    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    hub.detach(host.socket);
    expect(vi.getTimerCount()).toBe(2);

    hub.dispose();

    expect(vi.getTimerCount()).toBe(0);
    expect(hub.rooms.size).toBe(0);
  });
});

describe("crown and rematch", () => {
  it("returns to the lobby, keeps claims, clears lastResult, and re-randomizes the first Seat", () => {
    hub.dispose();
    hub = createHub({ rngFactory: () => rematchRng() });

    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    const guest = connectSeat(hub, room);
    startTwoPlayerGame(hub, host, guest);
    expect(room.game?.firstSeat).toBe(0);

    // Setup shortcut: put Seat 0 at 20 VP in the buy step, then crown via endTurn.
    const game = room.game;
    if (game === null) {
      throw new Error("no Game to crown");
    }
    room.game = {
      ...game,
      phase: "buying",
      turn: { seat: 0, number: 1 },
      monsters: game.monsters.map((monster) =>
        monster.seat === 0 ? { ...monster, vp: 20 } : monster,
      ),
    };

    sendCommand(hub, host, { type: "endTurn" });

    expect(room.phase).toBe("lobby");
    expect(room.game).toBeNull();
    expect(room.lastResult?.winnerSeat).toBe(0);
    expect(room.seats[0]?.monsterId).toBe("alienoid");
    expect(room.seats[1]?.monsterId).toBe("kraken");
    expect(room.seats.every((seat) => !seat.ready)).toBe(true);
    expect(room.gameNumber).toBe(1);

    sendCommand(hub, host, { type: "setReady", ready: true });
    sendCommand(hub, guest, { type: "setReady", ready: true });
    sendCommand(hub, host, { type: "startGame" });

    expect(room.phase).toBe("playing");
    expect(room.lastResult).toBeNull();
    expect(room.gameNumber).toBe(2);
    expect(room.game?.firstSeat).toBe(1);
    expect(room.game?.monsters.map((monster) => monster.monsterId)).toEqual(["alienoid", "kraken"]);
    expect(host.socket.latest().room.gameNumber).toBe(2);
    expect(host.socket.latest().game?.firstSeat).toBe(1);
  });
});

describe("kick", () => {
  it("rejects a mid-Game kick without freeing the Seat or revoking the token", () => {
    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    const guest = connectSeat(hub, room);
    startTwoPlayerGame(hub, host, guest);

    const version = room.version;
    sendCommand(hub, host, { type: "kick", seat: 1 });

    const error = host.socket.messages().findLast((message) => message.type === "error");
    expect(error?.type).toBe("error");
    if (error?.type === "error") {
      expect(error.code).toBe("illegal_phase");
    }
    expect(room.version).toBe(version);
    expect(room.seats[1]?.token).toBe(guest.token);
    expect(room.revokedTokens.has(guest.token)).toBe(false);
    expect(guest.socket.closed).toBeNull();
  });
});
