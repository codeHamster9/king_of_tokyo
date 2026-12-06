// @vitest-environment jsdom

import type { RoomView } from "@kot/protocol";
import { describe, expect, it } from "vitest";
import { parsePath, resolveRedirect, screenFor } from "../src/router";

const room = (overrides: Partial<RoomView> = {}): RoomView => ({
  code: "ABC123",
  phase: "lobby",
  hostSeat: 0,
  gameNumber: 0,
  seats: [0, 1, 2, 3, 4, 5].map((seat) => ({
    seat,
    occupied: seat < 2,
    monsterId: seat < 2 ? "alienoid" : null,
    ready: seat < 2,
    connected: seat < 2,
  })),
  lastResult: null,
  ...overrides,
});

const result = {
  winnerSeat: 0,
  standings: [{ seat: 0, monsterId: "alienoid", vp: 20, life: 7, eliminated: false }],
};

describe("parsePath", () => {
  it("parses the landing page, the bare Room path, and the three screens", () => {
    expect(parsePath("/")).toEqual({ kind: "landing" });
    expect(parsePath("/r/ABC123")).toEqual({ kind: "room", code: "ABC123", view: "bare" });
    expect(parsePath("/r/abc123/lobby")).toEqual({ kind: "room", code: "ABC123", view: "lobby" });
    expect(parsePath("/r/abc123/table")).toEqual({ kind: "room", code: "ABC123", view: "table" });
    expect(parsePath("/r/abc123/result")).toEqual({ kind: "room", code: "ABC123", view: "result" });
    expect(parsePath("/r/abc123/table/")).toEqual({ kind: "room", code: "ABC123", view: "table" });
  });

  it("treats anything else as an unknown path", () => {
    expect(parsePath("/r/abc123/chat")).toEqual({ kind: "unknown" });
    expect(parsePath("/elsewhere")).toEqual({ kind: "unknown" });
  });
});

describe("redirect matrix from docs/v2-screens.md", () => {
  const cases: Array<{
    path: string;
    view: "bare" | "lobby" | "table" | "result";
    phase: "lobby" | "playing";
    lastResult: boolean;
    expected: string | null;
  }> = [
    {
      path: "/r/ABC123",
      view: "bare",
      phase: "playing",
      lastResult: false,
      expected: "/r/ABC123/table",
    },
    {
      path: "/r/ABC123",
      view: "bare",
      phase: "lobby",
      lastResult: false,
      expected: "/r/ABC123/lobby",
    },
    { path: "/r/ABC123/lobby", view: "lobby", phase: "lobby", lastResult: false, expected: null },
    {
      path: "/r/ABC123/lobby",
      view: "lobby",
      phase: "playing",
      lastResult: false,
      expected: "/r/ABC123/table",
    },
    { path: "/r/ABC123/table", view: "table", phase: "playing", lastResult: false, expected: null },
    {
      path: "/r/ABC123/table",
      view: "table",
      phase: "lobby",
      lastResult: true,
      expected: "/r/ABC123/result",
    },
    {
      path: "/r/ABC123/table",
      view: "table",
      phase: "lobby",
      lastResult: false,
      expected: "/r/ABC123/lobby",
    },
    { path: "/r/ABC123/result", view: "result", phase: "lobby", lastResult: true, expected: null },
    {
      path: "/r/ABC123/result",
      view: "result",
      phase: "lobby",
      lastResult: false,
      expected: "/r/ABC123/lobby",
    },
    {
      path: "/r/ABC123/result",
      view: "result",
      phase: "playing",
      lastResult: false,
      expected: "/r/ABC123/table",
    },
  ];

  it.each(cases)("$path with $phase (lastResult: $lastResult) redirects to $expected", (item) => {
    const route = parsePath(item.path);
    expect(route.kind).toBe("room");
    if (route.kind !== "room") return;
    expect(
      resolveRedirect(
        route,
        room({
          phase: item.phase,
          lastResult: item.lastResult ? result : null,
        }),
      ),
    ).toBe(item.expected);
  });

  it("never redirects a legal path to another path", () => {
    const legal = [
      { path: "/r/ABC123/lobby", phase: "lobby" as const, lastResult: false },
      { path: "/r/ABC123/table", phase: "playing" as const, lastResult: false },
      { path: "/r/ABC123/result", phase: "lobby" as const, lastResult: true },
    ];
    for (const item of legal) {
      const route = parsePath(item.path);
      if (route.kind !== "room") throw new Error("expected room route");
      const current = room({ phase: item.phase, lastResult: item.lastResult ? result : null });
      expect(resolveRedirect(route, current)).toBeNull();
      expect(screenFor(route, current)).not.toBeNull();
    }
  });
});
