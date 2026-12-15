// @vitest-environment jsdom

import type { Command, Snapshot } from "@kot/protocol";
import { describe, expect, it } from "vitest";
import {
  type Connector,
  createRoomStore,
  type RoomConnection,
  type SocketHandlers,
} from "../src/store";

function snapshot(version: number): Snapshot {
  return {
    version,
    serverTime: "2026-01-01T00:00:00.000Z",
    contentPack: "base-v2",
    room: {
      code: "ABC123",
      phase: "lobby",
      hostSeat: 0,
      gameNumber: 0,
      seats: [0, 1, 2, 3, 4, 5].map((seat) => ({
        seat,
        occupied: seat === 0,
        monsterId: seat === 0 ? "alienoid" : null,
        ready: false,
        connected: seat === 0,
      })),
      lastResult: null,
    },
    game: null,
    you: {
      seat: 0,
      isHost: true,
      isYourTurn: false,
      canAnswerDecision: false,
      private: { peekedCardIds: [] },
    },
  };
}

function harness() {
  const sent: Command[] = [];
  const handlers: { current: SocketHandlers | null } = { current: null };
  const closed: { count: number } = { count: 0 };
  const connector: Connector = (_code, next) => {
    handlers.current = next;
    const connection: RoomConnection = {
      send: (data) => sent.push(JSON.parse(data) as Command),
      close: () => {
        closed.count += 1;
      },
    };
    return connection;
  };
  const store = createRoomStore(connector);
  const current = () => {
    const next = handlers.current;
    if (next === null) throw new Error("not connected");
    return next;
  };
  return { store, sent, current, closed };
}

describe("room store", () => {
  it("connects and reports the initial connection state", () => {
    const { store, current } = harness();
    expect(store.getState()).toMatchObject({
      snapshot: null,
      pending: false,
      connection: "connecting",
      closeReason: null,
    });

    store.connect("abc123");
    expect(store.getState().connection).toBe("connecting");
    current().onOpen();
    expect(store.getState().connection).toBe("open");
  });

  it("replaces the Snapshot wholesale only when the version increases", () => {
    const { store, current } = harness();
    store.connect("ABC123");
    current().onOpen();

    current().onSnapshot(snapshot(3));
    expect(store.getState().snapshot?.version).toBe(3);

    current().onSnapshot(snapshot(2));
    expect(store.getState().snapshot?.version).toBe(3);

    current().onSnapshot(snapshot(3));
    expect(store.getState().snapshot?.version).toBe(3);

    current().onSnapshot(snapshot(4));
    expect(store.getState().snapshot?.version).toBe(4);
  });

  it("stamps every Command with the version last seen and one in flight", () => {
    const { store, current, sent } = harness();
    store.connect("ABC123");
    current().onOpen();
    current().onSnapshot(snapshot(7));

    store.send({ type: "roll", reroll: [] });
    expect(sent).toEqual([{ type: "roll", reroll: [], expectedVersion: 7 }]);
    expect(store.getState().pending).toBe(true);

    // ADR-0009: one Command in flight per tab.
    store.send({ type: "commitRoll" });
    expect(sent).toHaveLength(1);

    current().onSnapshot(snapshot(8));
    expect(store.getState().pending).toBe(false);
    store.send({ type: "commitRoll" });
    expect(sent[1]).toEqual({ type: "commitRoll", expectedVersion: 8 });
  });

  it("does not send before a Snapshot arrives", () => {
    const { store, current, sent } = harness();
    store.connect("ABC123");
    current().onOpen();

    store.send({ type: "setReady", ready: true });
    expect(sent).toEqual([]);
    expect(store.getState().pending).toBe(false);
  });

  it("replaces the Snapshot from a stale_version error and never retries", () => {
    const { store, current, sent } = harness();
    store.connect("ABC123");
    current().onOpen();
    current().onSnapshot(snapshot(2));
    store.send({ type: "setReady", ready: true });

    current().onError({
      type: "error",
      code: "stale_version",
      message: "stale",
      snapshot: snapshot(5),
    });

    expect(store.getState().snapshot?.version).toBe(5);
    expect(store.getState().pending).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it("clears pending on an error without a Snapshot", () => {
    const { store, current } = harness();
    store.connect("ABC123");
    current().onOpen();
    current().onSnapshot(snapshot(2));
    store.send({ type: "startGame" });

    current().onError({ type: "error", code: "not_host", message: "not host" });
    expect(store.getState().pending).toBe(false);
  });

  it("records a fatal close reason and keeps the last Snapshot", () => {
    const { store, current } = harness();
    store.connect("ABC123");
    current().onOpen();
    current().onSnapshot(snapshot(4));

    current().onClose(4404, "unknown_room");
    expect(store.getState()).toMatchObject({
      connection: "closed",
      closeReason: "unknown_room",
      snapshot: { version: 4 },
    });
  });

  it("reports a non-fatal close as reconnecting, not as a close reason", () => {
    const { store, current } = harness();
    store.connect("ABC123");
    current().onOpen();
    current().onSnapshot(snapshot(4));

    current().onClose(1006, "");
    expect(store.getState()).toMatchObject({ connection: "closed", closeReason: null });
  });

  it("drops the old Snapshot when connecting to a different Room", () => {
    const { store, current } = harness();
    store.connect("ABC123");
    current().onOpen();
    current().onSnapshot(snapshot(4));

    store.connect("XYZ789");
    expect(store.getState().snapshot).toBeNull();
    expect(store.getState().connection).toBe("connecting");
  });
});
