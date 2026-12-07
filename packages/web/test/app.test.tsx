// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { RoomStore, StoreState } from "../src/store";
import { makeResult, makeSnapshot } from "./fixtures";

afterEach(cleanup);
beforeEach(() => {
  window.history.replaceState(null, "", "/");
});
function fakeStore(state: StoreState): RoomStore {
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    connect: vi.fn(),
    disconnect: vi.fn(),
    send: vi.fn(() => false),
  };
}

function state(overrides: Partial<StoreState> = {}): StoreState {
  return {
    snapshot: null,
    pending: false,
    connection: "open",
    closeReason: null,
    ...overrides,
  };
}

describe("App", () => {
  it("renders the landing page with Create Room and Join", () => {
    render(<App store={fakeStore(state())} />);
    expect(screen.getByRole("heading", { name: /king of tokyo/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create Room" })).toBeTruthy();
    expect(screen.getByLabelText("Room code")).toBeTruthy();
  });

  it("replaces an illegal table path with the lobby", async () => {
    window.history.replaceState(null, "", "/r/ABC123/table");
    const replace = vi.spyOn(window.history, "replaceState");
    const snapshot = makeSnapshot();
    render(<App store={fakeStore(state({ snapshot }))} />);

    await waitFor(() => expect(window.location.pathname).toBe("/r/ABC123/lobby"));
    expect(replace).toHaveBeenCalledWith(null, "", "/r/ABC123/lobby");
    expect(screen.getByRole("button", { name: "Start Game" })).toBeTruthy();
    replace.mockRestore();
  });

  it("renders the result from lastResult at /result", async () => {
    window.history.replaceState(null, "", "/r/ABC123/result");
    const snapshot = makeSnapshot({ room: { lastResult: makeResult() } });
    render(<App store={fakeStore(state({ snapshot }))} />);

    await waitFor(() => expect(window.location.pathname).toBe("/r/ABC123/result"));
    expect(screen.getByRole("heading", { name: /Alienoid wins/i })).toBeTruthy();
  });

  it("shows the connecting spinner before the first Snapshot", () => {
    window.history.replaceState(null, "", "/r/ABC123");
    render(<App store={fakeStore(state({ connection: "connecting" }))} />);
    expect(screen.getByText("Connecting…")).toBeTruthy();
  });

  it("keeps the last Snapshot dimmed while reconnecting", () => {
    window.history.replaceState(null, "", "/r/ABC123/lobby");
    const snapshot = makeSnapshot();
    render(<App store={fakeStore(state({ snapshot, connection: "closed" }))} />);

    expect(screen.getByText("Reconnecting…")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Start Game" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("shows a closed Room with a link home", () => {
    window.history.replaceState(null, "", "/r/ABC123/lobby");
    const snapshot = makeSnapshot();
    render(<App store={fakeStore(state({ snapshot, closeReason: "unknown_room" }))} />);

    expect(screen.getByText("This Room has closed")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/");
  });

  it("shows a kicked Operator the removal message", () => {
    window.history.replaceState(null, "", "/r/ABC123/table");
    const snapshot = makeSnapshot({
      room: { phase: "playing" },
      game: { phase: "awaitingRoll" },
      you: { isYourTurn: true },
    });
    render(<App store={fakeStore(state({ snapshot, closeReason: "token_revoked" }))} />);

    expect(screen.getByText("You were removed from this Room")).toBeTruthy();
  });

  it("puts a handshake rejection on the join screen", () => {
    window.history.replaceState(null, "", "/r/ABC123");
    render(<App store={fakeStore(state({ closeReason: "room_full" }))} />);

    expect(screen.getByText("This Room is full")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create Room" })).toBeTruthy();
  });

  it("shows Room not found for an unknown code", () => {
    window.history.replaceState(null, "", "/r/ZZZZZZ");
    render(<App store={fakeStore(state({ closeReason: "unknown_room" }))} />);
    expect(screen.getByText("Room not found")).toBeTruthy();
  });

  it("routes the join screen to the bare Room path", async () => {
    const store = fakeStore(state());
    render(<App store={store} />);

    fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "XYZ789" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    await waitFor(() => expect(window.location.pathname).toBe("/r/XYZ789"));
  });
});
