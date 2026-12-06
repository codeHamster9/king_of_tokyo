import { describe, expect, it } from "vitest";
import type { ContentPack, GameState, PendingDecision } from "../src/index.js";
import { eliminateMonster } from "../src/index.js";
import { monster, newGame, pack, scriptedRng, withMonster } from "./helpers.js";

/** Adds start-of-turn Acid Attack to the fixture so Abandon can fire it. */
const triggerPack: ContentPack = {
  ...pack,
  cards: [
    ...pack.cards,
    {
      id: "fixture.acid-attack",
      name: "Acid Attack",
      cost: 1,
      kind: "keep",
      effects: [
        {
          type: "trigger",
          on: "startOfTurn",
          effects: [{ type: "damageAttackable", amount: 1 }],
        },
      ],
    },
  ],
};

const otherSeatChoice: PendingDecision = {
  id: "choice-1-1-0",
  seat: 1,
  kind: "choice",
  payload: {
    event: "startOfTurn",
    cardId: "fixture.acid-attack",
    triggerIndex: 0,
    source: 1,
    choice: "confirm",
    options: [],
  },
  responses: ["accept", "pass"],
  default: "pass",
};

function prompted(game: GameState, seat: number): GameState {
  return {
    ...game,
    phase: "awaitingYield",
    prompt: { id: "yield-test", seat, kind: "yield", attack: 3, wounds: 2 },
  };
}

describe("eliminateMonster (policy Abandon)", () => {
  it("marks the Monster eliminated, empties Tokyo, and discards its keeps", () => {
    const game = withMonster(withMonster(newGame(3), 2, { place: "city" }), 2, {
      keeps: ["fixture.keep.max-life"],
    });

    const next = eliminateMonster(game, 2);

    expect(monster(next, 2)).toMatchObject({
      life: 0,
      eliminated: true,
      place: "outside",
      keeps: [],
    });
    expect(next.discard).toContain("fixture.keep.max-life");
    expect(next.turn).toEqual(game.turn);
    expect(next.phase).toBe(game.phase);
    expect(next.result).toBeNull();
    // Immutable: the input Game is untouched.
    expect(monster(game, 2).eliminated).toBe(false);
  });

  it("passes the Turn when the eliminated Monster was the active Seat", () => {
    const game = newGame(3);
    expect(game.turn.seat).toBe(0);

    const next = eliminateMonster(game, 0);

    expect(next.turn).toEqual({ seat: 1, number: 2 });
    expect(next.phase).toBe("awaitingRoll");
    expect(next.dice).toEqual([]);
    expect(next.rollsUsed).toBe(0);
  });

  it("clears a Prompt owned by the eliminated Seat and returns to buying", () => {
    const game = prompted(newGame(3), 2);
    expect(game.turn.seat).toBe(0);

    const next = eliminateMonster(game, 2);

    expect(next.prompt).toBeNull();
    expect(next.phase).toBe("buying");
    expect(next.turn.seat).toBe(0);
  });

  it("runs the new Turn's start-of-turn work when the active Seat abandons", () => {
    const game = withMonster(newGame(3), 1, {
      place: "city",
      keeps: ["fixture.acid-attack"],
    });
    expect(game.turn.seat).toBe(0);

    const next = eliminateMonster(game, 0, triggerPack, scriptedRng());

    expect(next.turn).toEqual({ seat: 1, number: 2 });
    // Tokyo VP and Acid Attack both ran for Seat 1; the attack hit Outside.
    expect(monster(next, 1).vp).toBe(2);
    expect(monster(next, 2).life).toBe(9);
  });

  it("keeps another Seat's pending Decisions when the active Seat abandons", () => {
    const game = withMonster(newGame(3), 0, { keeps: [] });
    const queued: GameState = { ...game, pendingDecisions: [otherSeatChoice] };

    const next = eliminateMonster(queued, 0, triggerPack, scriptedRng());

    expect(next.turn.seat).toBe(1);
    expect(next.pendingDecisions).toEqual([otherSeatChoice]);
    expect(next.phase).toBe("awaitingYield");
  });

  it("crowns the last standing Monster immediately", () => {
    const game = newGame(2);

    const next = eliminateMonster(game, 1);

    expect(next.phase).toBe("ended");
    expect(next.prompt).toBeNull();
    expect(next.result?.winnerSeat).toBe(0);
    expect(next.result?.standings).toHaveLength(2);
    expect(next.result?.standings.find((standing) => standing.seat === 1)?.eliminated).toBe(true);
  });

  it("is a no-op for an already eliminated Monster", () => {
    const game = withMonster(newGame(2), 1, { life: 0, eliminated: true, place: "outside" });
    expect(eliminateMonster(game, 1)).toBe(game);
  });

  it("throws for a Seat that is not in the Game", () => {
    const game = newGame(2);
    expect(() => eliminateMonster(game, 3)).toThrow(/no Monster at seat 3/);
  });

  it("uses the packed content only for ids, not names", () => {
    const game = withMonster(newGame(2), 1, { keeps: [pack.cards[0]?.id ?? ""] });
    const next = eliminateMonster(game, 1);
    expect(next.discard).toEqual([pack.cards[0]?.id]);
  });
});
