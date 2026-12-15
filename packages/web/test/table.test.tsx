// @vitest-environment jsdom

import type { Decision } from "@kot/protocol";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Table } from "../src/screens/Table";
import type { CommandBody } from "../src/store";
import {
  makeChoice,
  makeDecision,
  makeExtraTurn,
  makeMimic,
  makeMonster,
  makeSnapshot,
} from "./fixtures";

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

/** A Game with `players` Monsters in Seat order, starting at Seat 0. */
function monstersFor(players: number) {
  const ids = ["alienoid", "cyber-bunny", "gigazaur", "kraken", "meka-dragon", "the-king"];
  return Array.from({ length: players }, (_, seat) =>
    makeMonster(seat, { monsterId: ids[seat] ?? "alienoid" }),
  );
}

describe("Table top bar and Monster boards", () => {
  it("shows the room, whose Turn it is, the phase, Life, Victory Points, Energy, and Tokyo", () => {
    const snapshot = makeSnapshot({
      room: { phase: "playing", gameNumber: 1 },
      game: {
        phase: "awaitingRoll",
        turn: { seat: 1, number: 3, dicePenalty: 0 },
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

  it("anchors the own board separately from the opponent grid", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: { monsters: monstersFor(3) },
        you: { seat: 1 },
      }),
    );

    const own = screen.getByTestId("own-board");
    expect(within(own).getByRole("article", { name: /Cyber Bunny board/i })).toBeTruthy();
    const opponents = screen.getByTestId("opponent-boards");
    expect(within(opponents).getByRole("article", { name: /Alienoid board/i })).toBeTruthy();
    expect(within(opponents).queryByRole("article", { name: /Cyber Bunny board/i })).toBeNull();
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
    expect(alienoid.getAttribute("data-eliminated")).toBe("true");
  });
});

describe("Tokyo City and Bay", () => {
  it("shows one Tokyo region with a City slot and no Bay at 2–4 players", () => {
    for (const players of [2, 3, 4]) {
      renderTable(
        makeSnapshot({
          room: { phase: "playing" },
          game: { monsters: monstersFor(players) },
        }),
      );
      expect(screen.getByTestId("tokyo-region")).toBeTruthy();
      const city = screen.getByTestId("tokyo-city");
      expect(within(city).getByText("City")).toBeTruthy();
      expect(within(city).getByText("Empty")).toBeTruthy();
      expect(screen.queryByTestId("tokyo-bay")).toBeNull();
      cleanup();
    }
  });

  it("shows City and Bay at 5–6 players and names the occupying Monsters", () => {
    for (const players of [5, 6]) {
      renderTable(
        makeSnapshot({
          room: { phase: "playing" },
          game: {
            monsters: monstersFor(players).map((monster, index) =>
              index === 0
                ? { ...monster, place: "city" as const }
                : index === 1
                  ? { ...monster, place: "bay" as const }
                  : monster,
            ),
          },
        }),
      );
      const city = screen.getByTestId("tokyo-city");
      const bay = screen.getByTestId("tokyo-bay");
      expect(within(city).getByText("City")).toBeTruthy();
      expect(within(bay).getByText("Bay")).toBeTruthy();
      expect(city.getAttribute("data-occupied")).toBe("true");
      expect(bay.getAttribute("data-occupied")).toBe("true");
      expect(within(city).getByText("Alienoid")).toBeTruthy();
      expect(within(bay).getByText("Cyber Bunny")).toBeTruthy();
      cleanup();
    }
  });

  it("hides the Bay once only four Monsters are alive", () => {
    const monsters = monstersFor(6).map((monster, index) =>
      index >= 4 ? { ...monster, eliminated: true, life: 0 } : monster,
    );
    renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: { monsters },
      }),
    );

    expect(screen.getByTestId("tokyo-city")).toBeTruthy();
    expect(screen.queryByTestId("tokyo-bay")).toBeNull();
    expect(
      screen.getByTestId("tokyo-region").querySelectorAll("[data-testid^='tokyo-']"),
    ).toHaveLength(1);
  });

  it("renders an empty Bay slot when no Monster holds it", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing" },
        game: { monsters: monstersFor(5) },
      }),
    );
    const bay = screen.getByTestId("tokyo-bay");
    expect(within(bay).getByText("Empty")).toBeTruthy();
    expect(bay.getAttribute("data-occupied")).toBe("false");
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
        game: { dice: [...dice], rollsUsed: 1, turn: { seat: 1, number: 2, dicePenalty: 0 } },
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

describe("Decision queue", () => {
  function yieldSnapshot(
    decisions: ReturnType<typeof makeDecision>[],
    you: Partial<{ seat: number; canAnswerDecision: boolean }> = {},
  ) {
    return makeSnapshot({
      serverTime: "2026-01-01T00:00:00.000Z",
      room: { phase: "playing", gameNumber: 1 },
      game: {
        phase: "awaitingYield",
        decisions,
        monsters: [
          makeMonster(0, { life: 4, maxLife: 10 }),
          makeMonster(1, { monsterId: "cyber-bunny" }),
        ],
      },
      you: { seat: 0, canAnswerDecision: true, ...you },
    });
  }

  it("shows the defender one modal with Attack, Wounds, Life left, place, and a countdown", () => {
    const { sent } = renderTable(
      yieldSnapshot([
        makeDecision({ id: "decision-1", payload: { attack: 3, wounds: 2, place: "city" } }),
      ]),
      { now: () => 0 },
    );

    const dialog = screen.getByRole("dialog", { name: /yield/i });
    expect(within(dialog).getByText(/Attack 3, Wounds taken 2/)).toBeTruthy();
    expect(within(dialog).getByText(/Life remaining: 4\/10/)).toBeTruthy();
    expect(within(dialog).getByText(/wounded in Tokyo City/)).toBeTruthy();
    expect(within(dialog).getByRole("timer").textContent).toBe("30s");

    fireEvent.click(within(dialog).getByRole("button", { name: "Stay" }));
    expect(sent).toEqual([{ type: "answerDecision", decisionId: "decision-1", response: "stay" }]);
  });

  it("names the Leave consequence and sends leave for the Bay", () => {
    const { sent } = renderTable(
      yieldSnapshot([
        makeDecision({ id: "decision-bay", payload: { attack: 4, wounds: 1, place: "bay" } }),
      ]),
    );
    const dialog = screen.getByRole("dialog", { name: /yield/i });
    expect(within(dialog).getByText(/you leave Tokyo Bay; the attacker enters/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Leave" }));
    expect(sent).toEqual([
      { type: "answerDecision", decisionId: "decision-bay", response: "leave" },
    ]);
  });

  it("renders one modal at a time, earliest deadline first, with a pending count", () => {
    const early = makeDecision({
      id: "decision-early",
      deadline: "2026-01-01T00:00:10.000Z",
      payload: { attack: 2, wounds: 1, place: "city" },
    });
    const late = makeDecision({
      id: "decision-late",
      deadline: "2026-01-01T00:00:25.000Z",
      payload: { attack: 5, wounds: 3, place: "bay" },
    });
    const { sent, rerender } = renderTable(yieldSnapshot([late, early]), { now: () => 0 });

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").textContent).toContain("Attack 2, Wounds taken 1");
    expect(screen.getByTestId("decision-pending").textContent).toBe("2 decisions pending");
    expect(screen.getByTestId("decision-queue").textContent).toBe("1 more decision waiting.");

    fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    expect(sent).toEqual([
      { type: "answerDecision", decisionId: "decision-early", response: "stay" },
    ]);

    // The next Snapshot drops the answered Decision; the later one takes the modal.
    rerender(yieldSnapshot([late]));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog").textContent).toContain("Attack 5, Wounds taken 3");
    expect(screen.getByTestId("decision-pending").textContent).toBe("1 decision pending");
    expect(screen.queryByTestId("decision-queue")).toBeNull();
  });

  it("uses the serverTime offset rather than the local clock", () => {
    renderTable(
      makeSnapshot({
        serverTime: new Date(10_000).toISOString(),
        room: { phase: "playing" },
        game: {
          phase: "awaitingYield",
          decisions: [makeDecision({ id: "decision-1", deadline: new Date(35_000).toISOString() })],
          monsters: [makeMonster(0, { life: 4 }), makeMonster(1)],
        },
        you: { canAnswerDecision: true },
      }),
      { now: () => 0 },
    );
    expect(screen.getByRole("timer").textContent).toBe("25s");
  });

  it("shows everyone else a banner with no buttons and no dialog", () => {
    renderTable(
      yieldSnapshot([makeDecision({ id: "decision-1", seat: 0 })], {
        seat: 1,
        canAnswerDecision: false,
      }),
      { now: () => 0 },
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Stay" })).toBeNull();
    expect(screen.getByText(/Alienoid is deciding whether to leave Tokyo City/i)).toBeTruthy();
    expect(screen.getByRole("timer").textContent).toBe("30s");
  });

  it("shows several public Decisions as non-blocking banners", () => {
    renderTable(
      yieldSnapshot(
        [
          makeDecision({ id: "decision-a", seat: 1 }),
          makeDecision({
            id: "decision-b",
            seat: 1,
            payload: { attack: 1, wounds: 0, place: "bay" },
          }),
        ],
        { seat: 0, canAnswerDecision: false },
      ),
    );
    expect(screen.getAllByTestId("decision-banner")).toHaveLength(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("adds the conditional Jets copy only when the defender keeps Jets", () => {
    const decisions = [makeDecision({ id: "decision-1" })];
    const { rerender } = renderTable(yieldSnapshot(decisions, { seat: 0 }), { now: () => 0 });
    expect(screen.queryByText(/Jets defers this Wound/i)).toBeNull();

    rerender(
      makeSnapshot({
        serverTime: "2026-01-01T00:00:00.000Z",
        room: { phase: "playing" },
        game: {
          phase: "awaitingYield",
          decisions,
          monsters: [makeMonster(0, { life: 4, keeps: ["card.jets"] }), makeMonster(1)],
        },
        you: { canAnswerDecision: true },
      }),
    );
    const dialog = screen.getByRole("dialog", { name: /yield/i });
    expect(within(dialog).getByText(/Jets defers this Wound/i)).toBeTruthy();
    expect(within(dialog).getByText(/If you do not answer, this defaults to Stay/i)).toBeTruthy();
  });
});

describe("v2.1 optional decisions", () => {
  function pendingSnapshot(
    decision: Decision,
    you: Partial<{ seat: number; canAnswerDecision: boolean }> = {},
  ) {
    return makeSnapshot({
      serverTime: "2026-01-01T00:00:00.000Z",
      room: { phase: "playing", gameNumber: 1 },
      game: {
        phase: "awaitingYield",
        decisions: [decision],
        monsters: [makeMonster(0), makeMonster(1, { monsterId: "cyber-bunny" })],
      },
      you: { seat: 0, canAnswerDecision: true, ...you },
    });
  }

  it("counts an optional reaction down and advertises Pass as the deadline default", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    try {
      const decision = makeChoice({
        id: "choice-confirm",
        payload: {
          event: "rollPattern",
          cardId: "card.omnivore",
          triggerIndex: 0,
          source: 0,
          choice: "confirm",
          options: [],
        },
      });
      const { sent } = renderTable(pendingSnapshot(decision), { now: () => Date.now() });

      const dialog = screen.getByRole("dialog", { name: /Omnivore/i });
      expect(within(dialog).getByRole("timer").textContent).toBe("15s");
      expect(within(dialog).getByTestId("decision-default").textContent).toBe(
        "If you do not answer, this defaults to Pass.",
      );

      act(() => {
        vi.advanceTimersByTime(15_000);
      });
      expect(within(dialog).getByRole("timer").textContent).toBe("0s");
      // The server owns the timeout and applies Pass; the client sends nothing.
      expect(sent).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("only the eligible Seat gets the reaction controls", () => {
    const decision = makeChoice({ id: "choice-other", seat: 1 });
    renderTable(pendingSnapshot(decision, { seat: 0, canAnswerDecision: true }), {
      now: () => 0,
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("decision-banner").getAttribute("data-kind")).toBe("choice");
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("submits the chosen Monster seat for a target choice", () => {
    const decision = makeChoice({
      id: "choice-monster",
      payload: {
        event: "attack",
        cardId: "card.healing-ray",
        triggerIndex: 0,
        source: 0,
        choice: "targetMonster",
        options: ["1"],
      },
    });
    const { sent } = renderTable(pendingSnapshot(decision), { now: () => 0 });

    const dialog = screen.getByRole("dialog", { name: /Choose a Monster/i });
    const accept = within(dialog).getByRole("button", { name: "Accept" }) as HTMLButtonElement;
    expect(accept.disabled).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: /Cyber Bunny \(Seat 2\)/ }));
    expect(accept.disabled).toBe(false);
    fireEvent.click(accept);

    expect(sent).toEqual([
      {
        type: "answerDecision",
        decisionId: "choice-monster",
        response: "accept",
        answer: { seat: 1 },
      },
    ]);
  });

  it("submits the chosen Keep card id for a Mimic offer", () => {
    const { sent } = renderTable(pendingSnapshot(makeMimic({ id: "mimic-copy" })), {
      now: () => 0,
    });

    const dialog = screen.getByRole("dialog", { name: /Mimic/i });
    fireEvent.click(within(dialog).getByRole("button", { name: /Armor Plating/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Accept" }));

    expect(sent).toEqual([
      {
        type: "answerDecision",
        decisionId: "mimic-copy",
        response: "accept",
        answer: { cardId: "card.armor-plating" },
      },
    ]);
  });

  it("submits a die index and the chosen face for an any-result change", () => {
    const decision = makeChoice({
      id: "choice-die",
      payload: {
        event: "startOfTurn",
        cardId: "card.plot-twist",
        triggerIndex: 0,
        source: 0,
        choice: "targetDie",
        options: ["2"],
      },
    });
    const snapshot = makeSnapshot({
      serverTime: "2026-01-01T00:00:00.000Z",
      room: { phase: "playing", gameNumber: 1 },
      game: {
        phase: "awaitingYield",
        decisions: [decision],
        dice: ["1", "2", "3"],
        monsters: [makeMonster(0), makeMonster(1, { monsterId: "cyber-bunny" })],
      },
      you: { seat: 0, canAnswerDecision: true },
    });
    const { sent } = renderTable(snapshot, { now: () => 0 });

    const dialog = screen.getByRole("dialog", { name: /Choose a die/i });
    const accept = within(dialog).getByRole("button", { name: "Accept" }) as HTMLButtonElement;
    expect(accept.disabled).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: /Die 3: 3/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Smash" }));
    expect(accept.disabled).toBe(false);
    fireEvent.click(accept);

    expect(sent).toEqual([
      {
        type: "answerDecision",
        decisionId: "choice-die",
        response: "accept",
        answer: { dieIndex: 2, face: "smash" },
      },
    ]);
  });

  it("accepts an extra turn with no answer payload and shows its dice penalty", () => {
    const { sent } = renderTable(pendingSnapshot(makeExtraTurn({ id: "extra-accept" })), {
      now: () => 0,
    });

    const dialog = screen.getByRole("dialog", { name: /extra turn/i });
    expect(within(dialog).getByText(/throws 1 fewer die/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Accept" }));

    expect(sent).toEqual([
      { type: "answerDecision", decisionId: "extra-accept", response: "accept" },
    ]);
  });
});

describe("activated Keeps", () => {
  it("collects a target and amount for Healing Ray", () => {
    const { sent } = renderTable(
      makeSnapshot({
        room: { phase: "playing", gameNumber: 1 },
        game: {
          phase: "buying",
          monsters: [
            makeMonster(0, { keeps: ["card.healing-ray"], energy: 10 }),
            makeMonster(1, { monsterId: "cyber-bunny", life: 6 }),
          ],
        },
        you: { isYourTurn: true },
      }),
    );

    fireEvent.change(screen.getByLabelText("Healing Ray target"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Healing Ray amount"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate Healing Ray" }));

    expect(sent).toEqual([
      { type: "activate", cardId: "card.healing-ray", targetSeat: 1, amount: 3 },
    ]);
  });

  it("collects a die and, when allowed, the new face", () => {
    const { sent } = renderTable(
      makeSnapshot({
        room: { phase: "playing", gameNumber: 1 },
        game: {
          phase: "awaitingRoll",
          dice: [...dice],
          monsters: [
            makeMonster(0, {
              keeps: ["card.herd-culler", "card.plot-twist"],
              energy: 5,
            }),
            makeMonster(1, { monsterId: "cyber-bunny" }),
          ],
        },
        you: { isYourTurn: true },
      }),
    );

    fireEvent.change(screen.getByLabelText("Herd Culler die"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate Herd Culler" }));
    fireEvent.change(screen.getByLabelText("Plot Twist die"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Plot Twist face"), { target: { value: "energy" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate Plot Twist" }));

    expect(sent).toEqual([
      { type: "activate", cardId: "card.herd-culler", dieIndex: 2 },
      { type: "activate", cardId: "card.plot-twist", dieIndex: 3, face: "energy" },
    ]);
  });

  it("lets Made in a Lab peek, and buy when the box is checked", () => {
    const { sent } = renderTable(
      makeSnapshot({
        room: { phase: "playing", gameNumber: 1 },
        game: {
          phase: "buying",
          monsters: [
            makeMonster(0, { keeps: ["card.made-in-a-lab"], energy: 5 }),
            makeMonster(1, { monsterId: "cyber-bunny" }),
          ],
        },
        you: { isYourTurn: true },
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Activate Made in a Lab" }));
    fireEvent.click(screen.getByLabelText("Made in a Lab buy"));
    fireEvent.click(screen.getByRole("button", { name: "Activate Made in a Lab" }));

    expect(sent).toEqual([
      { type: "activate", cardId: "card.made-in-a-lab", buy: false },
      { type: "activate", cardId: "card.made-in-a-lab", buy: true },
    ]);
  });

  it("collects the owner and Keep for Parasitic Tentacles", () => {
    const { sent } = renderTable(
      makeSnapshot({
        room: { phase: "playing", gameNumber: 1 },
        game: {
          phase: "buying",
          monsters: [
            makeMonster(0, { keeps: ["card.parasitic-tentacles"], energy: 5 }),
            makeMonster(1, { monsterId: "cyber-bunny", keeps: ["card.armor-plating"] }),
          ],
        },
        you: { isYourTurn: true },
      }),
    );

    fireEvent.change(screen.getByLabelText("Parasitic Tentacles target"), {
      target: { value: "1" },
    });
    fireEvent.change(screen.getByLabelText("Parasitic Tentacles keep"), {
      target: { value: "card.armor-plating" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Activate Parasitic Tentacles" }));

    expect(sent).toEqual([
      {
        type: "activate",
        cardId: "card.parasitic-tentacles",
        targetSeat: 1,
        keepCardId: "card.armor-plating",
      },
    ]);
  });

  it("renders a no-payload anyTime activation such as Wings only on your Turn", () => {
    const base = {
      room: { phase: "playing" as const, gameNumber: 1 },
      game: {
        phase: "awaitingRoll" as const,
        monsters: [
          makeMonster(0, { keeps: ["card.wings"], energy: 5 }),
          makeMonster(1, { monsterId: "cyber-bunny" }),
        ],
      },
    };
    const { sent } = renderTable(makeSnapshot({ ...base, you: { isYourTurn: true } }));
    fireEvent.click(screen.getByRole("button", { name: "Activate Wings" }));
    expect(sent).toEqual([{ type: "activate", cardId: "card.wings" }]);

    cleanup();

    renderTable(makeSnapshot({ ...base, you: { isYourTurn: false } }));
    expect(screen.queryByTestId("activations")).toBeNull();
  });

  it("keeps a buying-only activation hidden outside the buy step", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing", gameNumber: 1 },
        game: {
          phase: "awaitingRoll",
          monsters: [
            makeMonster(0, { keeps: ["card.made-in-a-lab"], energy: 5 }),
            makeMonster(1, { monsterId: "cyber-bunny" }),
          ],
        },
        you: { isYourTurn: true },
      }),
    );

    expect(screen.queryByRole("button", { name: "Activate Made in a Lab" })).toBeNull();
  });
});

describe("private peeks", () => {
  it("shows the owner's peeked cards and nothing for another viewer", () => {
    const base = {
      room: { phase: "playing" as const, gameNumber: 1 },
      game: { phase: "buying" as const },
    };
    const owner = renderTable(
      makeSnapshot({
        ...base,
        you: { private: { peekedCardIds: ["card.made-in-a-lab"] } },
      }),
    );
    expect(screen.getByTestId("private-peek")).toBeTruthy();
    expect(screen.getByText("Made in a Lab")).toBeTruthy();
    expect(screen.getByText(/Only you can see these cards/i)).toBeTruthy();
    void owner;

    cleanup();

    renderTable(
      makeSnapshot({
        ...base,
        you: { seat: 1, private: { peekedCardIds: [] } },
      }),
    );
    expect(screen.queryByTestId("private-peek")).toBeNull();
    expect(screen.queryByText("Made in a Lab")).toBeNull();
  });
});

describe("tokens, Shields, and extra turns", () => {
  it("renders Poison, Shrink, and Smoke on the Monster and the queued extra turn", () => {
    renderTable(
      makeSnapshot({
        room: { phase: "playing", gameNumber: 1 },
        game: {
          turn: { seat: 0, number: 2, dicePenalty: 2 },
          monsters: [
            makeMonster(0, {
              tokens: { poison: 1, shrink: 2, smoke: 3 },
              keeps: ["card.poison-spit"],
            }),
            makeMonster(1, {
              monsterId: "cyber-bunny",
              mimic: { cardId: "card.armor-plating", seat: 0 },
            }),
          ],
          extraTurns: [{ seat: 0, dicePenalty: 1 }],
          shields: [1],
        },
      }),
      { now: () => 0 },
    );

    const own = screen.getByTestId("board-0");
    expect(within(own).getByTestId("tokens-0")).toBeTruthy();
    expect(within(own).getByText("Poison 1")).toBeTruthy();
    expect(within(own).getByText("Shrink 2")).toBeTruthy();
    expect(within(own).getByText("Smoke 3")).toBeTruthy();
    expect(within(own).getByTestId("extra-turn-0")).toBeTruthy();
    expect(within(own).getByText(/Extra turn queued \(−1 dice\)/)).toBeTruthy();
    expect(screen.getByTestId("dice-penalty").textContent).toBe("Dice penalty −2");

    const other = screen.getByTestId("board-1");
    expect(within(other).getByTestId("mimic-1").textContent).toContain("Mimicking Armor Plating");
    expect(within(other).getByTestId("shield-1")).toBeTruthy();
    expect(within(other).queryByTestId("tokens-1")).toBeNull();
  });
});
