import { BASE_V2 } from "@kot/content";
import type { GameState, MonsterState, PendingDecision, Rng } from "@kot/engine";
import type { Command, ServerMessage, Snapshot } from "@kot/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type HubOptions, RoomHub } from "../src/hub.js";
import type { Room, SocketLike } from "../src/rooms.js";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");

const MONSTER_IDS = [
  "alienoid",
  "cyber-bunny",
  "gigazaur",
  "kraken",
  "meka-dragon",
  "the-king",
] as const;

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
 * The first `BASE_V2.cards.length` RNG calls set up the Game: one first Seat
 * plus the 65-call shuffle. Every later call is a die face, all Smashes.
 */
function allSmashRng(): Rng {
  let calls = 0;
  return {
    nextInt(maxExclusive: number) {
      calls += 1;
      if (calls <= BASE_V2.cards.length) {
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
      if (calls === BASE_V2.cards.length + 1) {
        return Math.min(1, maxExclusive - 1);
      }
      return 0;
    },
  };
}

function createHub(options: HubOptions = {}): RoomHub {
  return new RoomHub({
    contentPack: BASE_V2,
    rngFactory: () => allSmashRng(),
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

function commandError(client: SeatClient): { code: string } | null {
  const message = client.socket.messages().findLast((entry) => entry.type === "error");
  return message?.type === "error" ? { code: message.code } : null;
}

/** Joins `count` Seats, claims a distinct Monster each, readies, and starts. */
function startGameWith(hub: RoomHub, room: Room, count: number, hostToken: string): SeatClient[] {
  const clients: SeatClient[] = [];
  for (let index = 0; index < count; index += 1) {
    clients.push(connectSeat(hub, room, index === 0 ? hostToken : null));
  }
  const [host, ...others] = clients;
  if (host === undefined) {
    throw new Error("no Host Seat");
  }
  clients.forEach((client, index) => {
    sendCommand(hub, client, { type: "claimMonster", monsterId: MONSTER_IDS[index] ?? "alienoid" });
  });
  for (const client of clients) {
    sendCommand(hub, client, { type: "setReady", ready: true });
  }
  sendCommand(hub, host, { type: "startGame" });
  return [host, ...others];
}

/** Rewrites the just-started Game into a deterministic scenario state. */
function patchGame(
  room: Room,
  patch: (game: GameState) => Partial<GameState> & { monsters?: MonsterState[] },
): void {
  const game = room.game;
  if (game === null) {
    throw new Error("no Game to patch");
  }
  room.game = { ...game, ...patch(game) };
}

/** Sets up a 2-player Game whose Seat 0 is about to attack the City. */
function reachCityDecision(hub: RoomHub, room: Room, hostToken: string): SeatClient[] {
  const clients = startGameWith(hub, room, 2, hostToken);
  const host = clients[0];
  if (host === undefined) {
    throw new Error("no host client");
  }
  patchGame(room, (game) => ({
    turn: { seat: 0, number: 1 },
    phase: "awaitingRoll",
    dice: [],
    rollsUsed: 0,
    prompt: null,
    decisions: [],
    yieldLeaves: [],
    yieldVacated: [],
    monsters: game.monsters.map((monster) =>
      monster.seat === 1 ? { ...monster, place: "city" } : monster,
    ),
  }));
  sendCommand(hub, host, { type: "roll", reroll: [] });
  sendCommand(hub, host, { type: "commitRoll" });
  return clients;
}

/**
 * Replaces the Game with a hand-built pause so the policy clocks can be driven
 * without depending on IDA-33's card content. `resume` replays the buy step.
 */
function openPending(
  room: Room,
  pending: readonly PendingDecision[],
  decisions: GameState["decisions"] = [],
): void {
  patchGame(room, () => ({
    turn: { seat: 0, number: 1 },
    phase: "awaitingYield",
    prompt: null,
    decisions,
    pendingDecisions: pending,
    resume: [{ kind: "buying" }],
    yieldLeaves: [],
    yieldVacated: [],
  }));
}

function extraTurnDecision(seat: number, id = "extra-1-0-0"): PendingDecision {
  return {
    id,
    seat,
    kind: "extraTurn",
    payload: { source: seat, dicePenalty: 0, cardId: "card.frenzy" },
    responses: ["accept", "pass"],
    default: "pass",
  };
}

function choiceDecision(seat: number, id = "choice-1-0-0"): PendingDecision {
  return {
    id,
    seat,
    kind: "choice",
    payload: {
      event: "otherRoll",
      cardId: "card.psychic-probe",
      triggerIndex: 0,
      source: seat === 0 ? 1 : 0,
      choice: "targetDie",
      options: ["0", "1"],
    },
    responses: ["accept", "pass"],
    default: "pass",
  };
}

function mimicDecision(seat: number, id = "mimic-1-0-0"): PendingDecision {
  return {
    id,
    seat,
    kind: "mimic",
    payload: { source: seat, options: ["card.armor-plating"], cost: 0 },
    responses: ["accept", "pass"],
    default: "pass",
  };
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

describe("Decision clock", () => {
  it("defaults an unanswered Yield Decision to stay after 30 s with one bump and one broadcast", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = reachCityDecision(hub, room, hostToken);
    const host = clients[0];
    const guest = clients[1];
    if (host === undefined || guest === undefined) {
      throw new Error("missing clients");
    }

    const prompted = host.socket.latest();
    const decision = prompted.game?.decisions[0];
    expect(decision).toBeDefined();
    expect(decision?.seat).toBe(1);
    expect(decision).toMatchObject({ kind: "yield", payload: { place: "city" } });
    expect(decision?.responses).toEqual(["stay", "leave"]);
    expect(prompted.you.canAnswerDecision).toBe(false);
    expect(guest.socket.latest().you.canAnswerDecision).toBe(true);
    const deadline = Date.parse(decision?.deadline ?? "");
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
    expect(room.game?.decisions).toEqual([]);
    expect(room.decisionDeadlines.size).toBe(0);
    expect(host.socket.frames.length).toBe(hostFrames + 1);
    expect(guest.socket.frames.length).toBe(guestFrames + 1);
    expect(host.socket.latest().version).toBe(version + 1);
    expect(guest.socket.latest().version).toBe(version + 1);
    expect(host.socket.latest().game?.phase).toBe("buying");
  });

  it("cancels the timer when the Decision is answered before the deadline", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = reachCityDecision(hub, room, hostToken);
    const host = clients[0];
    const guest = clients[1];
    if (host === undefined || guest === undefined) {
      throw new Error("missing clients");
    }

    const decision = host.socket.latest().game?.decisions[0];
    expect(decision).toBeDefined();
    sendCommand(hub, guest, {
      type: "answerDecision",
      decisionId: decision?.id ?? "",
      response: "stay",
    });

    const answeredVersion = room.version;
    const hostFrames = host.socket.frames.length;
    const guestFrames = guest.socket.frames.length;
    expect(room.game?.decisions).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(30_000);

    expect(room.version).toBe(answeredVersion);
    expect(host.socket.frames.length).toBe(hostFrames);
    expect(guest.socket.frames.length).toBe(guestFrames);
  });
});

describe("v2.1 Decision clocks", () => {
  it("defaults an unanswered optional Decision to pass after 15 s, once, with one broadcast", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = startGameWith(hub, room, 2, hostToken);
    const host = clients[0];
    const guest = clients[1];
    if (host === undefined || guest === undefined) {
      throw new Error("missing clients");
    }

    openPending(room, [extraTurnDecision(0)]);
    // A second tab for the same Seat re-reconciles the policy and schedules the
    // clock exactly as a reconnect would.
    const tab = connectSeat(hub, room, host.token);
    const opened = tab.socket.latest();
    const decision = opened.game?.decisions[0];
    expect(decision?.kind).toBe("extraTurn");
    expect(decision?.responses).toEqual(["accept", "pass"]);
    expect(opened.you.canAnswerDecision).toBe(true);
    const deadline = Date.parse(decision?.deadline ?? "");
    expect(deadline - Date.parse(opened.serverTime)).toBe(15_000);

    const version = room.version;
    const frames = tab.socket.frames.length;
    const guestFrames = guest.socket.frames.length;

    vi.advanceTimersByTime(14_999);
    expect(room.version).toBe(version);
    expect(tab.socket.frames.length).toBe(frames);

    vi.advanceTimersByTime(1);

    expect(room.version).toBe(version + 1);
    expect(room.game?.pendingDecisions).toEqual([]);
    expect(room.game?.phase).toBe("buying");
    // The documented default is pass, so no extra turn is granted.
    expect(room.game?.extraTurns).toEqual([]);
    expect(tab.socket.frames.length).toBe(frames + 1);
    expect(guest.socket.frames.length).toBe(guestFrames + 1);
    expect(tab.socket.latest().game?.phase).toBe("buying");
    expect(vi.getTimerCount()).toBe(0);

    // A fired clock never applies twice.
    vi.advanceTimersByTime(60_000);
    expect(room.version).toBe(version + 1);
    expect(tab.socket.frames.length).toBe(frames + 1);
  });

  it("defaults an unanswered choice Decision to pass after 15 s, once", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = startGameWith(hub, room, 2, hostToken);
    const host = clients[0];
    if (host === undefined) {
      throw new Error("missing host");
    }

    openPending(room, [choiceDecision(0)]);
    const tab = connectSeat(hub, room, host.token);
    const opened = tab.socket.latest();
    const decision = opened.game?.decisions[0];
    expect(decision?.kind).toBe("choice");
    expect(Date.parse(decision?.deadline ?? "") - Date.parse(opened.serverTime)).toBe(15_000);

    const version = room.version;
    const frames = tab.socket.frames.length;

    vi.advanceTimersByTime(14_999);
    expect(room.version).toBe(version);
    expect(room.game?.pendingDecisions).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(room.version).toBe(version + 1);
    expect(room.game?.pendingDecisions).toEqual([]);
    expect(room.game?.phase).toBe("buying");
    expect(tab.socket.frames.length).toBe(frames + 1);

    vi.advanceTimersByTime(60_000);
    expect(room.version).toBe(version + 1);
    expect(tab.socket.frames.length).toBe(frames + 1);
  });

  it("defaults an unanswered Mimic offer to pass after 15 s", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = startGameWith(hub, room, 2, hostToken);
    const host = clients[0];
    if (host === undefined) {
      throw new Error("missing host");
    }

    openPending(room, [mimicDecision(0)]);
    const tab = connectSeat(hub, room, host.token);
    const opened = tab.socket.latest();
    const decision = opened.game?.decisions[0];
    expect(decision?.kind).toBe("mimic");
    expect(Date.parse(decision?.deadline ?? "") - Date.parse(opened.serverTime)).toBe(15_000);

    const version = room.version;

    vi.advanceTimersByTime(15_000);
    expect(room.version).toBe(version + 1);
    expect(room.game?.pendingDecisions).toEqual([]);
    expect(room.game?.phase).toBe("buying");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("times out a Choice in one Room without touching another Room's Yield", () => {
    const first = createRoom(hub);
    const firstClients = startGameWith(hub, first.room, 2, first.hostToken);
    const firstHost = firstClients[0];
    if (firstHost === undefined) {
      throw new Error("missing first host");
    }
    openPending(first.room, [choiceDecision(0)]);
    connectSeat(hub, first.room, firstHost.token);

    const second = createRoom(hub);
    reachCityDecision(hub, second.room, second.hostToken);

    const firstVersion = first.room.version;
    const secondVersion = second.room.version;
    const secondDecision = second.room.game?.decisions?.[0];
    expect(secondDecision?.kind).toBe("yield");

    // The optional clock is shorter: it fires without releasing the Yield.
    vi.advanceTimersByTime(15_000);
    expect(first.room.version).toBe(firstVersion + 1);
    expect(first.room.game?.pendingDecisions).toEqual([]);
    expect(first.room.game?.phase).toBe("buying");
    expect(second.room.version).toBe(secondVersion);
    expect((second.room.game?.decisions ?? []).map((decision) => decision.id)).toEqual([
      secondDecision?.id,
    ]);
    expect(vi.getTimerCount()).toBe(1);

    // The mandatory clock fires on its own 30 s mark.
    vi.advanceTimersByTime(15_000);
    expect(second.room.version).toBe(secondVersion + 1);
    expect(second.room.game?.decisions).toEqual([]);
    expect(second.room.game?.phase).toBe("buying");
    expect(first.room.version).toBe(firstVersion + 1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("runs one clock per Decision: 30 s for a Yield and 15 s for an optional pause", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = startGameWith(hub, room, 2, hostToken);
    const host = clients[0];
    if (host === undefined) {
      throw new Error("missing host");
    }

    openPending(
      room,
      [extraTurnDecision(0)],
      [
        {
          id: "yield-1-1-0",
          seat: 1,
          kind: "yield",
          attack: 3,
          wounds: 2,
          place: "city",
        },
      ],
    );
    const tab = connectSeat(hub, room, host.token);
    const decisions = tab.socket.latest().game?.decisions ?? [];
    expect(decisions).toHaveLength(2);

    const extra = decisions.find((decision) => decision.kind === "extraTurn");
    const yieldDecision = decisions.find((decision) => decision.kind === "yield");
    expect(Date.parse(extra?.deadline ?? "") - NOW).toBe(15_000);
    expect(Date.parse(yieldDecision?.deadline ?? "") - NOW).toBe(30_000);

    const version = room.version;
    const frames = tab.socket.frames.length;

    vi.advanceTimersByTime(15_000);
    expect(room.version).toBe(version + 1);
    expect(room.game?.pendingDecisions).toEqual([]);
    expect(room.game?.decisions?.map((decision) => decision.id)).toEqual(["yield-1-1-0"]);
    expect(room.game?.phase).toBe("awaitingYield");
    expect(tab.socket.frames.length).toBe(frames + 1);

    vi.advanceTimersByTime(15_000);
    expect(room.version).toBe(version + 2);
    expect(room.game?.decisions).toEqual([]);
    expect(room.game?.phase).toBe("buying");
    expect(tab.socket.frames.length).toBe(frames + 2);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Room isolation", () => {
  it("runs optional clocks only in the Room that owns the Decision", () => {
    const first = createRoom(hub);
    startGameWith(hub, first.room, 2, first.hostToken);
    openPending(first.room, [extraTurnDecision(0)]);
    connectSeat(hub, first.room, first.hostToken);

    const second = createRoom(hub);
    startGameWith(hub, second.room, 2, second.hostToken);
    openPending(second.room, [extraTurnDecision(0)]);
    connectSeat(hub, second.room, second.hostToken);

    const firstVersion = first.room.version;
    const secondVersion = second.room.version;

    vi.advanceTimersByTime(15_000);

    expect(first.room.version).toBe(firstVersion + 1);
    expect(first.room.game?.pendingDecisions).toEqual([]);
    expect(second.room.version).toBe(secondVersion + 1);
    expect(second.room.game?.pendingDecisions).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("fires a Decision timeout only in the Room that owns it", () => {
    const first = createRoom(hub);
    reachCityDecision(hub, first.room, first.hostToken);

    const second = createRoom(hub);
    startGameWith(hub, second.room, 2, second.hostToken);
    // The second Game stays in awaitingRoll: no Decision, no clock.

    const firstVersion = first.room.version;
    const secondVersion = second.room.version;

    vi.advanceTimersByTime(30_000);

    expect(first.room.version).toBe(firstVersion + 1);
    expect(first.room.game?.decisions).toEqual([]);
    expect(second.room.version).toBe(secondVersion);
    expect(second.room.game?.decisions).toEqual([]);
  });
});

describe("six-player Decisions", () => {
  it("starts with six Seats, places City and Bay, and resolves two Yield Decisions", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = startGameWith(hub, room, 6, hostToken);
    const host = clients[0];
    const cityDefender = clients[1];
    const bayDefender = clients[2];
    if (host === undefined || cityDefender === undefined || bayDefender === undefined) {
      throw new Error("missing clients");
    }
    expect(room.game?.monsters).toHaveLength(6);

    patchGame(room, (game) => ({
      turn: { seat: 0, number: 1 },
      phase: "awaitingRoll",
      dice: [],
      rollsUsed: 0,
      prompt: null,
      decisions: [],
      yieldLeaves: [],
      yieldVacated: [],
      monsters: game.monsters.map((monster) => {
        if (monster.seat === 1) return { ...monster, place: "city" as const };
        if (monster.seat === 2) return { ...monster, place: "bay" as const };
        return monster;
      }),
    }));

    sendCommand(hub, host, { type: "roll", reroll: [] });
    sendCommand(hub, host, { type: "commitRoll" });

    const open = host.socket.latest();
    expect(open.game?.phase).toBe("awaitingYield");
    expect(open.game?.decisions.map((decision) => decision.seat)).toEqual([1, 2]);
    expect(
      open.game?.decisions.map((decision) =>
        decision.kind === "yield" ? decision.payload.place : null,
      ),
    ).toEqual(["city", "bay"]);
    expect(open.you.canAnswerDecision).toBe(false);
    expect(cityDefender.socket.latest().you.canAnswerDecision).toBe(true);
    expect(bayDefender.socket.latest().you.canAnswerDecision).toBe(true);
    expect(vi.getTimerCount()).toBe(2);

    const [cityDecision, bayDecision] = open.game?.decisions ?? [];
    if (cityDecision === undefined || bayDecision === undefined) {
      throw new Error("expected two Decisions");
    }

    // Wrong Seat and unknown ids are rejected without a version bump.
    const before = room.version;
    sendCommand(hub, cityDefender, {
      type: "answerDecision",
      decisionId: bayDecision.id,
      response: "leave",
    });
    expect(commandError(cityDefender)).toEqual({ code: "not_your_turn" });
    sendCommand(hub, cityDefender, {
      type: "answerDecision",
      decisionId: "yield-99-1",
      response: "leave",
    });
    expect(commandError(cityDefender)).toEqual({ code: "unknown_decision" });
    expect(room.version).toBe(before);

    // One answer leaves the batch open with the other Decision still pending.
    sendCommand(hub, bayDefender, {
      type: "answerDecision",
      decisionId: bayDecision.id,
      response: "leave",
    });
    expect(room.game?.phase).toBe("awaitingYield");
    expect(room.game?.decisions?.map((decision) => decision.seat)).toEqual([1]);
    expect(vi.getTimerCount()).toBe(1);

    sendCommand(hub, cityDefender, {
      type: "answerDecision",
      decisionId: cityDecision.id,
      response: "leave",
    });

    const resolved = host.socket.latest();
    expect(resolved.game?.phase).toBe("buying");
    expect(resolved.game?.decisions).toEqual([]);
    expect(resolved.game?.monsters.find((monster) => monster.seat === 0)?.place).toBe("city");
    expect(resolved.game?.monsters.find((monster) => monster.seat === 1)?.place).toBe("outside");
    expect(resolved.game?.monsters.find((monster) => monster.seat === 2)?.place).toBe("outside");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("fires both simultaneous deadlines once each through the versioned path", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = startGameWith(hub, room, 6, hostToken);
    const host = clients[0];
    if (host === undefined) {
      throw new Error("missing host");
    }
    patchGame(room, (game) => ({
      turn: { seat: 0, number: 1 },
      phase: "awaitingRoll",
      dice: [],
      rollsUsed: 0,
      prompt: null,
      decisions: [],
      yieldLeaves: [],
      yieldVacated: [],
      monsters: game.monsters.map((monster) => {
        if (monster.seat === 1) return { ...monster, place: "city" as const };
        if (monster.seat === 2) return { ...monster, place: "bay" as const };
        return monster;
      }),
    }));
    sendCommand(hub, host, { type: "roll", reroll: [] });
    sendCommand(hub, host, { type: "commitRoll" });

    const version = room.version;
    const hostFrames = host.socket.frames.length;

    vi.advanceTimersByTime(30_000);

    expect(room.version).toBe(version + 2);
    expect(room.game?.phase).toBe("buying");
    expect(room.game?.decisions).toEqual([]);
    expect(host.socket.frames.length).toBe(hostFrames + 2);
    expect(host.socket.latest().version).toBe(version + 2);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Abandon clock", () => {
  it("removes the Operator after 60 s and crowns the last standing Monster", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = startGameWith(hub, room, 2, hostToken);
    const [host, guest] = clients;
    if (host === undefined || guest === undefined) {
      throw new Error("missing clients");
    }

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
    expect(room.seats[0]).toMatchObject({ monsterId: null, token: null });
    expect(room.seats[1]?.token).toBe(guest.token);
    expect(room.seats[1]?.monsterId).toBe("cyber-bunny");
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
    const clients = startGameWith(hub, room, 2, hostToken);
    const host = clients[0];
    if (host === undefined) {
      throw new Error("missing host");
    }
    expect(room.game?.firstSeat).toBe(0);

    patchGame(room, (game) => ({
      phase: "buying",
      turn: { seat: 0, number: 1 },
      monsters: game.monsters.map((monster) =>
        monster.seat === 0 ? { ...monster, vp: 20 } : monster,
      ),
    }));

    sendCommand(hub, host, { type: "endTurn" });

    expect(room.phase).toBe("lobby");
    expect(room.game).toBeNull();
    expect(room.lastResult?.winnerSeat).toBe(0);
    expect(room.seats[0]?.monsterId).toBe("alienoid");
    expect(room.seats[1]?.monsterId).toBe("cyber-bunny");
    expect(room.seats.every((seat) => !seat.ready)).toBe(true);
    expect(room.gameNumber).toBe(1);

    for (const client of clients) {
      sendCommand(hub, client, { type: "setReady", ready: true });
    }
    sendCommand(hub, host, { type: "startGame" });

    expect(room.phase).toBe("playing");
    expect(room.lastResult).toBeNull();
    expect(room.gameNumber).toBe(2);
    expect(room.game?.firstSeat).toBe(1);
    expect(host.socket.latest().room.gameNumber).toBe(2);
    expect(host.socket.latest().game?.firstSeat).toBe(1);
  });
});

describe("kick", () => {
  it("rejects a mid-Game kick without freeing the Seat or revoking the token", () => {
    const { room, hostToken } = createRoom(hub);
    const clients = startGameWith(hub, room, 2, hostToken);
    const [host, guest] = clients;
    if (host === undefined || guest === undefined) {
      throw new Error("missing clients");
    }

    const version = room.version;
    sendCommand(hub, host, { type: "kick", seat: 1 });

    expect(commandError(host)).toEqual({ code: "illegal_phase" });
    expect(room.version).toBe(version);
    expect(room.seats[1]?.token).toBe(guest.token);
    expect(room.revokedTokens.has(guest.token)).toBe(false);
    expect(guest.socket.closed).toBeNull();
  });
});

describe("lobby slots", () => {
  it("frees a claim and Ready when a Monster is released", () => {
    const { room, hostToken } = createRoom(hub);
    const host = connectSeat(hub, room, hostToken);
    sendCommand(hub, host, { type: "claimMonster", monsterId: "alienoid" });
    sendCommand(hub, host, { type: "setReady", ready: true });
    sendCommand(hub, host, { type: "releaseMonster" });

    expect(room.seats[0]?.monsterId).toBeNull();
    expect(room.seats[0]?.ready).toBe(false);
    expect(host.socket.latest().room.seats[0]).toMatchObject({
      occupied: true,
      monsterId: null,
      ready: false,
    });
  });
});
