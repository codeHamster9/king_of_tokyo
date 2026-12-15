import { describe, expect, it } from "vitest";
import type { GameState } from "../src/index.js";
import { createGame, step } from "../src/index.js";
import {
  firstSeatRng,
  monster,
  newGame,
  newGameFirst,
  pack,
  scriptedRng,
  seats,
  six,
  withMonster,
} from "./helpers.js";

function roll(game: GameState, faces: Parameters<typeof six>) {
  return step(
    game,
    { type: "roll", seat: game.turn.seat, reroll: [] },
    pack,
    scriptedRng(...six(...faces)),
  );
}

function commit(game: GameState) {
  return step(game, { type: "commitRoll", seat: game.turn.seat }, pack, scriptedRng());
}

function endTurn(game: GameState, seat = game.turn.seat) {
  return step(game, { type: "endTurn", seat }, pack, scriptedRng());
}

/** Reaches the buy step without changing VP, Energy, Life, or Place. */
function buying(game: GameState): GameState {
  return commit(roll(game, ["heart", "heart", "heart", "heart", "heart", "heart"]));
}

function quietTurn(game: GameState): GameState {
  return endTurn(commit(roll(game, ["1", "1", "1", "1", "1", "1"])));
}

describe("Turn", () => {
  it("passes clockwise from the first Seat", () => {
    let game = newGameFirst(0, 3);
    expect(game.firstSeat).toBe(0);
    expect(game.turn).toEqual({ seat: 0, number: 1 });

    game = quietTurn(game);
    expect(game.turn).toEqual({ seat: 1, number: 2 });
    game = quietTurn(game);
    expect(game.turn).toEqual({ seat: 2, number: 3 });
    game = quietTurn(game);
    expect(game.turn).toEqual({ seat: 0, number: 4 });
  });

  it("honours the random first Seat, not Seat 0", () => {
    let game = newGameFirst(2, 3);
    expect(game.firstSeat).toBe(2);
    expect(game.turn.seat).toBe(2);
    game = quietTurn(game);
    expect(game.turn.seat).toBe(0);
    game = quietTurn(game);
    expect(game.turn.seat).toBe(1);
    game = quietTurn(game);
    expect(game.turn.seat).toBe(2);
  });

  it("preserves gaps between Room Seats", () => {
    const game = createGame(
      seats("alienoid", "cyber-bunny", "gigazaur").map((seat, index) => ({
        ...seat,
        seat: index === 0 ? 0 : index === 1 ? 2 : 3,
      })),
      pack,
      firstSeatRng,
    );
    expect(game.monsters.map((candidate) => candidate.seat)).toEqual([0, 2, 3]);
    expect(game.turn.seat).toBe(0);
    const after = quietTurn(game);
    expect(after.turn.seat).toBe(2);
  });

  it("clears dice and restores awaitingRoll at the start of a Turn", () => {
    let game = newGame();
    game = roll(game, ["smash", "2", "3", "heart", "energy", "1"]);
    game = commit(game);
    expect(game.dice).toHaveLength(6);
    game = endTurn(game);
    expect(game.phase).toBe("awaitingRoll");
    expect(game.dice).toEqual([]);
    expect(game.rollsUsed).toBe(0);
    expect(game.prompt).toBeNull();
  });

  it("skips eliminated Monsters", () => {
    let game = newGame(3);
    game = withMonster(game, 1, { eliminated: true, life: 0 });
    game = quietTurn(game);
    expect(game.turn.seat).toBe(2);
    game = quietTurn(game);
    expect(game.turn.seat).toBe(0);
  });

  it("rejects endTurn from another Seat, another phase, or an ended Game", () => {
    let game = newGame();
    expect(endTurn(game, 1)).toEqual(game);

    const buying = commit(roll(game, ["1", "1", "1", "1", "1", "1"]));
    expect(endTurn(buying, 1)).toEqual(buying);

    game = endTurn(buying);
    expect(endTurn({ ...game, phase: "ended" })).toEqual({ ...game, phase: "ended" });
  });
});

describe("Victory Points and the crown", () => {
  it("wins at 20 Victory Points at end of turn", () => {
    let game = withMonster(newGame(), 0, { vp: 20 });
    game = endTurn(buying(game));
    expect(game.phase).toBe("ended");
    expect(game.result?.winnerSeat).toBe(0);
    expect(game.result?.standings).toEqual([
      { seat: 0, monsterId: "alienoid", vp: 20, life: 10, eliminated: false },
      { seat: 1, monsterId: "cyber-bunny", vp: 0, life: 10, eliminated: false },
    ]);
  });

  it("lists the 20 VP winner first, then survivors by Victory Points", () => {
    let game = withMonster(newGame(3), 0, { vp: 20 });
    game = withMonster(game, 1, { vp: 3 });
    game = withMonster(game, 2, { vp: 9 });
    game = endTurn(buying(game));

    expect(game.result?.standings.map((standing) => standing.seat)).toEqual([0, 2, 1]);
  });

  it("keeps playing below 20", () => {
    let game = withMonster(newGame(), 0, { vp: 19 });
    game = endTurn(buying(game));
    expect(game.phase).toBe("awaitingRoll");
    expect(game.result).toBeNull();
    expect(game.turn.seat).toBe(1);
  });

  it("does not crown from Victory Points gained during Resolve Dice", () => {
    let game = withMonster(newGame(), 0, { vp: 19 });
    game = commit(roll(game, ["1", "1", "1", "1", "1", "1"]));
    expect(monster(game, 0).vp).toBe(23);
    expect(game.result).toBeNull();
    expect(game.phase).toBe("buying");

    game = endTurn(game);
    expect(game.result?.winnerSeat).toBe(0);
  });

  it("checks 20 Victory Points before advancing to the next Turn", () => {
    let game = withMonster(newGame(), 0, { vp: 20 });
    game = withMonster(game, 1, { place: "city" });
    game = endTurn(buying(game));
    expect(game.result?.winnerSeat).toBe(0);
    expect(game.turn.seat).toBe(0);
    expect(monster(game, 1).vp).toBe(0);
  });

  it("crowns the last Monster standing immediately", () => {
    let game = withMonster(newGame(), 1, { place: "city", life: 1 });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(game.phase).toBe("ended");
    expect(game.result?.winnerSeat).toBe(0);
    expect(monster(game, 1).eliminated).toBe(true);
    expect(monster(game, 0).place).toBe("outside");
  });

  it("lists the last standing winner first, then eliminated Monsters in reverse elimination order", () => {
    let game = withMonster(newGame(3), 1, { place: "city", life: 1 });
    game = withMonster(game, 2, { place: "city", life: 1 });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));

    expect(game.result?.winnerSeat).toBe(0);
    expect(game.result?.standings.map((standing) => standing.seat)).toEqual([0, 2, 1]);
  });

  it("never crowns an eliminated Monster even with 20 Victory Points", () => {
    let game = withMonster(newGame(3), 1, { place: "city", life: 1, vp: 20 });
    game = commit(roll(game, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(game, 1).eliminated).toBe(true);
    expect(game.result).toBeNull();
    expect(game.turn.seat).toBe(0);
  });

  it("reports every Monster in the standings, eliminated ones included", () => {
    let game = withMonster(newGame(3), 1, { place: "city", life: 1 });
    game = withMonster(game, 2, { life: 0, eliminated: true, vp: 7 });
    game = commit(roll(game, ["smash", "smash", "1", "1", "1", "1"]));
    expect(game.result?.winnerSeat).toBe(0);
    expect(game.result?.standings).toHaveLength(3);
    expect(game.result?.standings.filter((standing) => standing.eliminated)).toHaveLength(2);
  });
});

describe("Tokyo at the start of a Turn", () => {
  it("grants 2 Victory Points for starting a Turn in Tokyo", () => {
    let game = withMonster(newGame(3), 0, {});
    game = withMonster(game, 1, { place: "city" });
    game = endTurn(commit(roll(game, ["1", "1", "1", "1", "1", "1"])));
    expect(game.turn.seat).toBe(1);
    expect(monster(game, 1).vp).toBe(2);
  });

  it("grants 1 Energy instead of Victory Points in a Duel", () => {
    let game = withMonster(newGame(2), 1, { place: "city" });
    game = endTurn(commit(roll(game, ["1", "1", "1", "1", "1", "1"])));
    expect(game.turn.seat).toBe(1);
    expect(monster(game, 1).vp).toBe(0);
    expect(monster(game, 1).energy).toBe(1);
  });

  it("does not crown from start-of-Turn Victory Points until end of turn", () => {
    let game = withMonster(newGame(3), 1, { place: "city", vp: 19 });
    game = endTurn(commit(roll(game, ["1", "1", "1", "1", "1", "1"])));
    expect(monster(game, 1).vp).toBe(21);
    expect(game.result).toBeNull();
    expect(game.phase).toBe("awaitingRoll");

    game = endTurn(commit(roll(game, ["1", "1", "1", "1", "1", "1"])));
    expect(game.result?.winnerSeat).toBe(1);
  });

  it("does not grant Tokyo Victory Points to a Monster outside Tokyo", () => {
    let game = newGame();
    game = endTurn(commit(roll(game, ["1", "1", "1", "1", "1", "1"])));
    expect(game.turn.seat).toBe(1);
    expect(monster(game, 1).vp).toBe(0);
  });
});
