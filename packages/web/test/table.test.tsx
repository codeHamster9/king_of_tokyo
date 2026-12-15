// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Table } from "../src/screens/Table";
import type { CommandBody } from "../src/store";
import { makeMonster, makeSnapshot } from "./fixtures";

afterEach(cleanup);

const dice = ["1", "2", "heart", "smash", "energy", "3"] as const;

function renderTable(
  snapshot = makeSnapshot({
    room: { phase: "playing", gameNumber: 1 },
    game: { dice: [...dice], rollsUsed: 1 },
    you: { isYourTurn: true },
  }),
  options: { disabled?: boolean; now?: () => number } = {},
): { sent: CommandBody[]; rerender: (next: Parameters<typeof Table>[0]["snapshot"]) => void } {
  const sent: CommandBody[] = [];
  const onCommand = (command: CommandBody): void => {
    sent.push(command);
  };
  const element = (next: Parameters<typeof Table>[0]["snapshot"]) => (
    <Table
      snapshot={next}
      disabled={options.disabled ?? false}
      now={options.now ?? Date.now}
      onCommand={onCommand}
    />
  );
  const view = render(element(snapshot));
  return { sent, rerender: (next) => view.rerender(element(next)) };
}

describe("Table top bar and Monster boards", () => {
  it("shows the room, whose Turn it is, the phase, Life, Victory Points, Energy, and Tokyo", () => {
    const snapshot = makeSnapshot({
      room: { phase: "playing", gameNumber: 1 },
      game: {
        phase: "awaitingRoll",
        turn: { seat: 1, number: 3 },
        monsters: [
          makeMonster(0, { life: 6, vp: 12, energy: 4, keeps: ["card.armor-plating"] }),
          makeMonster(1, {
            monsterId: "cyber-bunny",
            place: "city",
            life: 8,
            vp: 7,
            energy: 2,
          }),
        ],
      },
    });
    renderTable(snapshot);

    expect(screen.getByText("ABC123")).toBeTruthy();
    expect(screen.getAllByText("Cyber Bunny").length).toBeGreaterThan(0);
    expect(screen.getByText("Turn 3")).toBeTruthy();
    expect(screen.getByText("Awaiting roll")).toBeTruthy();

    const alienoid = screen.getByRole("article", { name: /Alienoid board/i });
    expect(within(alienoid).getByText("Life 6/10")).toBeTruthy();
    expect(within(alienoid).getByText("Victory Points 12")).toBeTruthy();
    expect(within(alienoid).getByText("Energy 4")).toBeTruthy();
    expect(within(alienoid).getByText("Armor Plating")).toBeTruthy();

    const bunny = screen.getByRole("article", { name: /Cyber Bunny board/i });
    expect(within(bunny).getByText("CITY")).toBeTruthy();
    expect(bunny.querySelector("img")?.getAttribute("src")).toBe("/monsters/cyber-bunny.svg");
  });

  it("marks eliminated Monsters", () => {
    const snapshot = makeSnapshot({
      room: { phase: "playing" },
      game: {
        monsters: [
          makeMonster(0, { life: 0, eliminated: true }),
          makeMonster(1, { monsterId: "cyber-bunny" }),
        ],
      },
    });
    renderTable(snapshot);
    const alienoid = screen.getByRole("article", { name: /Alienoid board/i });
    expect(within(alienoid).getByText("Eliminated")).toBeTruthy();
  });
});

describe("Dice tray", () => {
  it("shows six empty slots before the first throw and rolls all dice", () => {
    const snapshot = makeSnapshot({
      room: { phase: "playing", gameNumber: 1 },
      game: { dice: [], rollsUsed: 0 },
      you: { isYourTurn: true },
    });
    const { sent } = renderTable(snapshot);

    expect(screen.getAllByRole("img", { name: /Empty die/ })).toHaveLength(6);
    expect(screen.getByText("throw 0 of 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(sent).toEqual([{ type: "roll", reroll: [] }]);
  });

  it("keeps dice locally and sends the complement as the reroll indices", () => {
    const { sent } = renderTable();

    fireEvent.click(screen.getByRole("button", { name: "Die 1: 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Die 4: Smash" }));
    expect(
      (screen.getByRole("button", { name: "Die 1: 1" }) as HTMLButtonElement).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Reroll" }));
    expect(sent).toEqual([{ type: "roll", reroll: [1, 2, 4, 5] }]);
  });

  it("clears the kept selection when a Snapshot brings new dice", () => {
    const { rerender } = renderTable();
    fireEvent.click(screen.getByRole("button", { name: "Die 1: 1" }));
    expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(1);

    rerender(
      makeSnapshot({
        version: 2,
        room: { phase: "playing", gameNumber: 1 },
        game: { dice: ["3", "3", "3", "3", "3", "3"], rollsUsed: 2 },
        you: { isYourTurn: true },
      }),
    );

    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });

  it("commits after at least one throw and hides Reroll on the last throw", () => {
    const { sent } = renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: { dice: [...dice], rollsUsed: 3 },
        you: { isYourTurn: true },
      }),
    );

    expect(screen.queryByRole("button", { name: "Reroll" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Commit" }));
    expect(sent).toEqual([{ type: "commitRoll" }]);
  });

  it("shows the server-derived fourth throw for Giant Brain", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: {
          dice: [...dice],
          rollsUsed: 1,
          throwsPerTurn: 4,
          monsters: [makeMonster(0, { keeps: ["card.giant-brain"] }), makeMonster(1)],
        },
        you: { isYourTurn: true },
      }),
    );
    expect(screen.getByText("throw 1 of 4")).toBeTruthy();
  });

  it("sizes the pre-roll tray from the acting Monster's Extra Head", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: { dice: [], rollsUsed: 0, diceCount: 7 },
        you: { isYourTurn: true },
      }),
    );
    expect(screen.getAllByRole("img", { name: /Empty die/ })).toHaveLength(7);
  });

  it("clears the kept selection on a reroll that produces identical faces", () => {
    const { rerender } = renderTable();
    fireEvent.click(screen.getByRole("button", { name: "Die 1: 1" }));
    expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(1);

    rerender(
      makeSnapshot({
        version: 2,
        room: { phase: "playing", gameNumber: 1 },
        game: { dice: [...dice], rollsUsed: 2 },
        you: { isYourTurn: true },
      }),
    );

    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });

  it("clears the kept selection on a new Turn even when the faces and throw count match", () => {
    const { rerender } = renderTable();
    fireEvent.click(screen.getByRole("button", { name: "Die 1: 1" }));
    expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(1);

    rerender(
      makeSnapshot({
        version: 2,
        room: { phase: "playing", gameNumber: 1 },
        game: { dice: [...dice], rollsUsed: 1, turn: { seat: 1, number: 2 } },
        you: { isYourTurn: true },
      }),
    );

    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });

  it("offers no dice controls while another Seat is acting", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: { dice: [...dice], rollsUsed: 1 },
        you: { isYourTurn: false },
      }),
    );
    expect(screen.queryByRole("button", { name: "Reroll" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Commit" })).toBeNull();
    expect(screen.getByText(/waiting for alienoid/i)).toBeTruthy();
  });
});

describe("Shop and buying", () => {
  it("buying shows costs, kinds, deck counts, and sends buy / sweep / endTurn", () => {
    const snapshot = makeSnapshot({
      room: { phase: "playing" },
      game: {
        phase: "buying",
        monsters: [makeMonster(0, { energy: 5 }), makeMonster(1)],
      },
      you: { isYourTurn: true },
    });
    const { sent } = renderTable(snapshot);

    const slot = screen.getByRole("article", { name: "Shop slot 1" });
    expect(within(slot).getByText("Alien Metabolism")).toBeTruthy();
    expect(within(slot).getByText("Cost: 3 Energy")).toBeTruthy();
    expect(within(slot).getByText("Keep")).toBeTruthy();
    expect(screen.getByText("Deck: 19")).toBeTruthy();
    expect(screen.getByText("Discard: 0")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Buy slot 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Sweep" }));
    fireEvent.click(screen.getByRole("button", { name: "End Turn" }));
    expect(sent).toEqual([{ type: "buy", slot: 0 }, { type: "sweep" }, { type: "endTurn" }]);
  });

  it("disables Buy for a Sold out slot and when Energy is short", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: {
          phase: "buying",
          shop: [null, "card.armor-plating", "card.heal"],
          monsters: [makeMonster(0, { energy: 1 }), makeMonster(1)],
        },
        you: { isYourTurn: true },
      }),
    );

    expect(screen.getByText("Sold out")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Buy slot 1" })).toBeNull();
    expect((screen.getByRole("button", { name: "Buy slot 2" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: "Sweep" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("shows the server-derived Shop price with Alien Metabolism applied", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: {
          phase: "buying",
          shopCosts: [2, 4, 3],
          monsters: [
            makeMonster(0, { energy: 2, keeps: ["card.alien-metabolism"] }),
            makeMonster(1),
          ],
        },
        you: { isYourTurn: true },
      }),
    );
    const slot = screen.getByRole("article", { name: "Shop slot 1" });
    expect(within(slot).getByText("Cost: 2 Energy")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Buy slot 1" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});

describe("Yield prompt", () => {
  const prompt = {
    id: "prompt-1",
    seat: 0,
    kind: "yield" as const,
    deadline: "2026-01-01T00:00:25.000Z",
    attack: 3,
    wounds: 2,
  };

  function yieldSnapshot(you: { canAnswerPrompt: boolean; seat?: number }) {
    return makeSnapshot({
      serverTime: "2026-01-01T00:00:00.000Z",
      room: { phase: "playing", gameNumber: 1 },
      game: {
        phase: "awaitingYield",
        prompt,
        monsters: [
          makeMonster(0, { life: 4, maxLife: 10 }),
          makeMonster(1, { monsterId: "cyber-bunny" }),
        ],
      },
      you: { seat: 0, ...you },
    });
  }

  it("shows the defender a modal with Life left and a countdown, and sends Stay or Leave", () => {
    const { sent } = renderTable(yieldSnapshot({ canAnswerPrompt: true }), {
      now: () => 0,
    });

    const dialog = screen.getByRole("dialog", { name: /yield/i });
    expect(within(dialog).getByText(/Attack 3, Wounds taken 2/)).toBeTruthy();
    expect(within(dialog).getByText(/Life remaining: 4\/10/)).toBeTruthy();
    expect(within(dialog).getByRole("timer").textContent).toBe("25s");

    fireEvent.click(within(dialog).getByRole("button", { name: "Stay" }));
    expect(sent).toEqual([{ type: "answerPrompt", promptId: "prompt-1", choice: "stay" }]);
  });

  it("names the Leave consequence and sends leave", () => {
    const { sent } = renderTable(yieldSnapshot({ canAnswerPrompt: true }));
    const dialog = screen.getByRole("dialog", { name: /yield/i });
    expect(within(dialog).getByText(/you leave Tokyo; the attacker enters/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Leave" }));
    expect(sent).toEqual([{ type: "answerPrompt", promptId: "prompt-1", choice: "leave" }]);
  });

  it("uses the serverTime offset rather than the local clock", () => {
    renderTable(
      makeSnapshot({
        serverTime: new Date(10_000).toISOString(),
        room: { phase: "playing" },
        game: {
          phase: "awaitingYield",
          prompt: { ...prompt, deadline: new Date(35_000).toISOString() },
          monsters: [makeMonster(0, { life: 4 }), makeMonster(1)],
        },
        you: { canAnswerPrompt: true },
      }),
      { now: () => 0 },
    );
    expect(screen.getByRole("timer").textContent).toBe("25s");
  });

  it("shows everyone else a banner with no buttons and no dialog", () => {
    renderTable(yieldSnapshot({ canAnswerPrompt: false }), { now: () => 0 });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Stay" })).toBeNull();
    expect(screen.getByText(/Alienoid is deciding whether to leave Tokyo/i)).toBeTruthy();
    expect(screen.getByRole("timer").textContent).toBe("25s");
  });
});
