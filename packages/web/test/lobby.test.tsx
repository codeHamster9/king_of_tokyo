// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Lobby } from "../src/screens/Lobby";
import type { CommandBody } from "../src/store";
import { makeResult, makeSeat, makeSnapshot } from "./fixtures";

afterEach(cleanup);

function renderLobby(snapshot = makeSnapshot(), disabled = false): { sent: CommandBody[] } {
  const sent: CommandBody[] = [];
  render(<Lobby snapshot={snapshot} disabled={disabled} onCommand={(c) => sent.push(c)} />);
  return { sent };
}

describe("Lobby", () => {
  it("renders the room code, join link, Host badge, and six Seats in order", () => {
    renderLobby();

    expect(screen.getByText("ABC123")).toBeTruthy();
    expect((screen.getByLabelText("Join link") as HTMLInputElement).value).toMatch(/\/r\/ABC123$/);
    expect(screen.getByText("2 of 2 players connected")).toBeTruthy();

    const seats = screen.getAllByRole("article");
    expect(seats).toHaveLength(6);
    expect(within(seats[0] as HTMLElement).getByText("Alienoid")).toBeTruthy();
    expect(within(seats[1] as HTMLElement).getByText("Cyber Bunny")).toBeTruthy();
    expect(within(seats[0] as HTMLElement).getByText("Host")).toBeTruthy();
    expect(within(seats[2] as HTMLElement).getByText("Empty")).toBeTruthy();
    expect(within(seats[5] as HTMLElement).getByText("Empty")).toBeTruthy();
  });

  it("renders a Monster's art and keeps its name as text", () => {
    renderLobby();
    const art = screen.getByRole("article", { name: /Seat 1: Alienoid/ }).querySelector("img");
    expect(art?.getAttribute("src")).toBe("/monsters/alienoid.svg");
    expect(art?.getAttribute("alt")).toBe("");
  });

  it("claims a Monster and disables a pick held by another Seat", () => {
    const snapshot = makeSnapshot({
      room: {
        seats: [
          makeSeat(0, { occupied: true, connected: true }),
          makeSeat(1, { occupied: true, monsterId: "cyber-bunny", connected: true }),
          makeSeat(2),
          makeSeat(3),
          makeSeat(4),
          makeSeat(5),
        ],
      },
    });
    const { sent } = renderLobby(snapshot);

    const picker = screen.getByLabelText("Monster");
    expect(
      (screen.getByRole("option", { name: "Cyber Bunny" }) as HTMLOptionElement).disabled,
    ).toBe(true);

    fireEvent.change(picker, { target: { value: "kraken" } });
    fireEvent.click(screen.getByRole("button", { name: "Claim" }));

    expect(sent).toEqual([{ type: "claimMonster", monsterId: "kraken" }]);
  });

  it("releases a claim", () => {
    const { sent } = renderLobby();
    fireEvent.click(screen.getByRole("button", { name: "Release" }));
    expect(sent).toEqual([{ type: "releaseMonster" }]);
  });

  it("marks ready and not ready", () => {
    const { sent } = renderLobby();
    const own = screen.getByRole("article", { name: /Seat 1/ });
    expect(within(own).getByText("Not ready")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ready" }));
    expect(sent).toEqual([{ type: "setReady", ready: true }]);
  });

  it("unreadies a ready Seat", () => {
    const snapshot = makeSnapshot({
      room: {
        seats: [
          makeSeat(0, { occupied: true, monsterId: "alienoid", ready: true, connected: true }),
          makeSeat(1, { occupied: true, monsterId: "cyber-bunny", ready: true, connected: true }),
          makeSeat(2),
          makeSeat(3),
          makeSeat(4),
          makeSeat(5),
        ],
      },
    });
    const { sent } = renderLobby(snapshot);
    fireEvent.click(screen.getByRole("button", { name: "Unready" }));
    expect(sent).toEqual([{ type: "setReady", ready: false }]);
  });

  it("shows the disabled Start reason as text", () => {
    const snapshot = makeSnapshot({
      room: {
        seats: [
          makeSeat(0, { occupied: true, monsterId: "alienoid", connected: true }),
          makeSeat(1, { occupied: true, connected: true }),
          makeSeat(2),
          makeSeat(3),
          makeSeat(4),
          makeSeat(5),
        ],
      },
    });
    renderLobby(snapshot);
    expect((screen.getByRole("button", { name: "Start Game" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByText("Every player must pick a Monster.")).toBeTruthy();
  });

  it("explains that every player must be ready", () => {
    renderLobby();
    expect(screen.getByText("Every player must be ready.")).toBeTruthy();
  });

  it("starts the Game when every occupied Seat is claimed and ready", () => {
    const snapshot = makeSnapshot({
      room: {
        seats: [
          makeSeat(0, { occupied: true, monsterId: "alienoid", ready: true, connected: true }),
          makeSeat(1, { occupied: true, monsterId: "cyber-bunny", ready: true, connected: true }),
          makeSeat(2),
          makeSeat(3),
          makeSeat(4),
          makeSeat(5),
        ],
      },
    });
    const { sent } = renderLobby(snapshot);

    const start = screen.getByRole("button", { name: "Start Game" }) as HTMLButtonElement;
    expect(start.disabled).toBe(false);
    expect(screen.queryByText("Every player must be ready.")).toBeNull();
    fireEvent.click(start);
    expect(sent).toEqual([{ type: "startGame" }]);
  });

  it("fills all six Seats and starts a six-player Game", () => {
    const ids = ["alienoid", "cyber-bunny", "gigazaur", "kraken", "meka-dragon", "the-king"];
    const snapshot = makeSnapshot({
      room: {
        seats: ids.map((monsterId, seat) =>
          makeSeat(seat, { occupied: true, monsterId, ready: true, connected: true }),
        ),
      },
    });
    const { sent } = renderLobby(snapshot);

    expect(screen.getAllByRole("article")).toHaveLength(6);
    expect(screen.getByRole("article", { name: "Seat 6: The King" })).toBeTruthy();
    expect(screen.getByText("6 of 6 players connected")).toBeTruthy();
    const start = screen.getByRole("button", { name: "Start Game" }) as HTMLButtonElement;
    expect(start.disabled).toBe(false);
    fireEvent.click(start);
    expect(sent).toEqual([{ type: "startGame" }]);
  });

  it("lets the Host kick another Seat, and hides Host actions from guests", () => {
    const { sent } = renderLobby();
    fireEvent.click(screen.getByRole("button", { name: "Kick Seat 2" }));
    expect(sent).toEqual([{ type: "kick", seat: 1 }]);
  });

  it("hides Kick and Start Game from a non-Host", () => {
    renderLobby(makeSnapshot({ you: { isHost: false } }));
    expect(screen.queryByRole("button", { name: "Start Game" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Kick Seat/ })).toBeNull();
  });

  it("links to the last result only while one exists", () => {
    const { unmount } = render(
      <Lobby snapshot={makeSnapshot({ room: { lastResult: makeResult() } })} onCommand={vi.fn()} />,
    );
    expect(screen.getByRole("link", { name: "View last result" }).getAttribute("href")).toBe(
      "/r/ABC123/result",
    );
    unmount();

    renderLobby();
    expect(screen.queryByRole("link", { name: "View last result" })).toBeNull();
  });

  it("disables every control while connecting or pending", () => {
    renderLobby(makeSnapshot(), true);
    for (const button of screen.getAllByRole("button")) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });
});
