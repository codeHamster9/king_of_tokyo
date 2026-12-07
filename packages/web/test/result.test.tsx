// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Result } from "../src/screens/Result";
import { makeResult, makeSnapshot } from "./fixtures";

afterEach(cleanup);

function renderResult(result = makeResult()) {
  render(<Result snapshot={makeSnapshot({ room: { phase: "lobby", lastResult: result } })} />);
}

describe("Result", () => {
  it("shows the winner with final Victory Points and Life", () => {
    renderResult();
    expect(screen.getByRole("heading", { name: /Alienoid wins/i })).toBeTruthy();
    expect(screen.getByText(/20 Victory Points/)).toBeTruthy();
    expect(screen.getByText(/6 Life/)).toBeTruthy();
  });

  it("lists every Seat in finishing order with VP, Life, and Eliminated", () => {
    renderResult();
    const rows = screen.getAllByRole("row").slice(1);

    expect(within(rows[0] as HTMLElement).getByText("Alienoid")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("20")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("No")).toBeTruthy();

    expect(within(rows[1] as HTMLElement).getByText("Cyber Bunny")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("12")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("Yes")).toBeTruthy();

    expect(within(rows[2] as HTMLElement).getByText("Kraken")).toBeTruthy();
  });

  it("shows No winner for an all-dead draw", () => {
    renderResult(
      makeResult({
        winnerSeat: null,
        standings: [
          { seat: 0, monsterId: "alienoid", vp: 10, life: 0, eliminated: true },
          { seat: 1, monsterId: "cyber-bunny", vp: 9, life: 0, eliminated: true },
        ],
      }),
    );
    expect(screen.getByRole("heading", { name: "No winner" })).toBeTruthy();
  });

  it("sends nothing: Back to lobby is a plain link to the lobby", () => {
    renderResult();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "Back to lobby" }).getAttribute("href")).toBe(
      "/r/ABC123/lobby",
    );
  });

  it("renders from lastResult, not from a Game", () => {
    render(
      <Result snapshot={makeSnapshot({ room: { phase: "lobby", lastResult: makeResult() } })} />,
    );
    expect(screen.queryByText(/Awaiting roll/)).toBeNull();
    expect(screen.getByText("Standings")).toBeTruthy();
  });
});
