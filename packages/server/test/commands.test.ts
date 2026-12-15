import { BASE_V2 } from "@kot/content";
import { createGame, createSeededRng, type GameState } from "@kot/engine";
import type { Command } from "@kot/protocol";
import { describe, expect, it } from "vitest";
import { applyAbandon, applyCommand, applyDecisionTimeout } from "../src/commands.js";
import { createEmptySeat, createRoom, type Room } from "../src/rooms.js";
import { buildSnapshot } from "../src/snapshot.js";

const MONSTER_IDS = [
  "alienoid",
  "cyber-bunny",
  "gigazaur",
  "kraken",
  "meka-dragon",
  "the-king",
] as const;

function baseRoom(): Room {
  const room = createRoom("ABC123", "tok_host", 0);
  const guest = createEmptySeat();
  guest.token = "tok_guest";
  guest.monsterId = "kraken";
  room.seats[1] = guest;
  return room;
}

function seat(room: Room, index: number) {
  const record = room.seats[index];
  if (record === undefined) {
    throw new Error(`no Seat ${index}`);
  }
  return record;
}

function context() {
  return { contentPack: BASE_V2, rng: createSeededRng(7) };
}

function gameWith(overrides: Partial<GameState>, seats = 2): GameState {
  const game = createGame(
    MONSTER_IDS.slice(0, seats).map((monsterId, seatIndex) => ({
      seat: seatIndex,
      monsterId,
    })),
    BASE_V2,
    createSeededRng(3),
  );
  return { ...game, turn: { seat: 0, number: 1 }, ...overrides };
}

function playingRoom(game: GameState, version = 4): Room {
  const room = baseRoom();
  room.phase = "playing";
  room.version = version;
  room.game = game;
  return room;
}

function apply(room: Room, seatIndex: number, command: Command) {
  return applyCommand(room, seatIndex, command, context());
}

describe("applyCommand error mapping", () => {
  it("maps an engine-unchanged roll to illegal_roll", () => {
    const room = playingRoom(gameWith({ phase: "awaitingRoll", rollsUsed: 0, dice: [] }));
    const result = apply(room, 0, { type: "roll", reroll: [0], expectedVersion: room.version });

    expect(result).toEqual({ ok: false, code: "illegal_roll", message: "that throw is not legal" });
    expect(room.version).toBe(4);
  });

  it("maps an unaffordable buy to illegal_purchase", () => {
    const game = gameWith({ phase: "buying" });
    const room = playingRoom(game);
    const result = apply(room, 0, { type: "buy", slot: 0, expectedVersion: room.version });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("illegal_purchase");
    }
    expect(room.game).toBe(game);
    expect(room.version).toBe(4);
  });

  it("maps a Command in the wrong phase to illegal_phase", () => {
    const room = playingRoom(gameWith({ phase: "buying" }));
    const result = apply(room, 0, { type: "commitRoll", expectedVersion: room.version });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("illegal_phase");
    }
  });

  it("rejects a stale version without touching the Room", () => {
    const game = gameWith({ phase: "awaitingRoll", rollsUsed: 0, dice: [] });
    const room = playingRoom(game);
    const result = apply(room, 0, { type: "roll", reroll: [], expectedVersion: room.version - 1 });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("stale_version");
    }
    expect(room.game).toBe(game);
    expect(room.version).toBe(4);
  });

  it("answers stale_version for a stale Command that would also be illegal", () => {
    const game = gameWith({ phase: "buying" });
    const room = playingRoom(game);
    // Seat 1 is seated but it is Seat 0's turn: authorization would be
    // not_your_turn, yet the stale version must win and mutate nothing.
    const result = apply(room, 1, { type: "endTurn", expectedVersion: room.version - 1 });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("stale_version");
    }
    expect(room.game).toBe(game);
    expect(room.version).toBe(4);
  });
});

describe("lobby rules", () => {
  it("rejects claiming a Monster another seated Operator holds", () => {
    const room = baseRoom();
    const result = apply(room, 0, {
      type: "claimMonster",
      monsterId: "kraken",
      expectedVersion: room.version,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("seat_taken");
    }
    expect(room.seats[0]?.monsterId).toBeNull();
  });

  it("requires a claim before Ready", () => {
    const room = baseRoom();
    const result = apply(room, 0, {
      type: "setReady",
      ready: true,
      expectedVersion: room.version,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("illegal_phase");
    }
    expect(room.seats[0]?.ready).toBe(false);
  });

  it("does not start until every occupied Seat is claimed and Ready", () => {
    const room = baseRoom();
    seat(room, 1).ready = false;
    const result = apply(room, 0, { type: "startGame", expectedVersion: room.version });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("illegal_phase");
    }
    expect(room.game).toBeNull();
    expect(room.phase).toBe("lobby");
  });

  it("starts a two-Seat Game, clears lastResult, and increments gameNumber", () => {
    const room = baseRoom();
    room.lastResult = { winnerSeat: 0, standings: [] };
    seat(room, 0).monsterId = "alienoid";
    seat(room, 0).ready = true;
    seat(room, 1).ready = true;

    const result = apply(room, 0, { type: "startGame", expectedVersion: room.version });

    expect(result.ok).toBe(true);
    expect(room.phase).toBe("playing");
    expect(room.gameNumber).toBe(1);
    expect(room.lastResult).toBeNull();
    expect(room.game?.monsters.map((monster) => monster.monsterId)).toEqual(["alienoid", "kraken"]);
    expect(room.version).toBe(1);
  });

  it("claims six distinct Monsters and starts a six-Seat Game", () => {
    const room = baseRoom();
    for (let index = 0; index < room.seats.length; index += 1) {
      const record = seat(room, index);
      record.token = index === 0 ? "tok_host" : `tok_${index}`;
      record.monsterId = MONSTER_IDS[index] ?? null;
      record.ready = true;
    }

    const result = apply(room, 0, { type: "startGame", expectedVersion: room.version });

    expect(result.ok).toBe(true);
    expect(room.game?.monsters).toHaveLength(6);
    expect(room.game?.monsters.map((monster) => monster.monsterId)).toEqual([
      "alienoid",
      "cyber-bunny",
      "gigazaur",
      "kraken",
      "meka-dragon",
      "the-king",
    ]);
  });

  it("kick revokes the token and returns its sockets for closing", () => {
    const room = baseRoom();
    const socket = { send: () => {}, close: () => {} };
    room.seats[1]?.sockets.add(socket);

    const result = apply(room, 0, { type: "kick", seat: 1, expectedVersion: room.version });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.kickedSockets).toEqual([socket]);
    }
    expect(room.revokedTokens.has("tok_guest")).toBe(true);
    expect(room.seats[1]?.token).toBeNull();
  });
});

describe("Decisions", () => {
  function roomWithDecisions(): Room {
    return playingRoom(
      gameWith({
        phase: "awaitingYield",
        decisions: [
          {
            id: "yield-1-0",
            seat: 0,
            kind: "yield",
            attack: 4,
            wounds: 2,
            place: "city",
          },
          {
            id: "yield-1-1",
            seat: 1,
            kind: "yield",
            attack: 4,
            wounds: 2,
            place: "bay",
          },
        ],
      }),
    );
  }

  it("rejects an unknown Decision and another Seat with the v2 codes", () => {
    const room = roomWithDecisions();
    const unknown = apply(room, 0, {
      type: "answerDecision",
      decisionId: "yield-9-0",
      response: "stay",
      expectedVersion: room.version,
    });
    expect(unknown).toMatchObject({ ok: false, code: "unknown_decision" });

    const wrongSeat = apply(room, 0, {
      type: "answerDecision",
      decisionId: "yield-1-1",
      response: "stay",
      expectedVersion: room.version,
    });
    expect(wrongSeat).toMatchObject({ ok: false, code: "not_your_turn" });
    expect(room.version).toBe(4);
  });

  it("answers one Decision while the other stays pending", () => {
    const room = roomWithDecisions();
    const result = apply(room, 1, {
      type: "answerDecision",
      decisionId: "yield-1-1",
      response: "stay",
      expectedVersion: room.version,
    });

    expect(result.ok).toBe(true);
    expect(room.version).toBe(5);
    expect(room.game?.phase).toBe("awaitingYield");
    expect(room.game?.decisions?.map((decision) => decision.id)).toEqual(["yield-1-0"]);
  });

  function roomWithPending(): Room {
    return playingRoom({
      ...gameWith({
        phase: "awaitingYield",
        resume: [{ kind: "buying" }],
      }),
      pendingDecisions: [
        {
          id: "extra-1-0-0",
          seat: 0,
          kind: "extraTurn",
          payload: { source: 0, dicePenalty: 0, cardId: "card.frenzy" },
          responses: ["accept", "pass"],
          default: "pass",
        },
        {
          id: "mimic-1-1-1",
          seat: 1,
          kind: "mimic",
          payload: { source: 1, options: ["card.armor-plating"], cost: 0 },
          responses: ["accept", "pass"],
          default: "pass",
        },
      ],
    });
  }

  it("accepts or passes a v2.1 pending Decision through the engine", () => {
    const room = roomWithPending();
    const accepted = apply(room, 0, {
      type: "answerDecision",
      decisionId: "extra-1-0-0",
      response: "accept",
      expectedVersion: room.version,
    });

    expect(accepted.ok).toBe(true);
    expect(room.version).toBe(5);
    expect(room.game?.extraTurns).toEqual([{ seat: 0, dicePenalty: 0 }]);
    expect(room.game?.pendingDecisions?.map((decision) => decision.id)).toEqual(["mimic-1-1-1"]);
    expect(room.game?.phase).toBe("awaitingYield");

    const passed = apply(room, 1, {
      type: "answerDecision",
      decisionId: "mimic-1-1-1",
      response: "pass",
      expectedVersion: room.version,
    });

    expect(passed.ok).toBe(true);
    expect(room.game?.pendingDecisions).toEqual([]);
    expect(room.game?.phase).toBe("buying");
  });

  it("rejects a pending Decision that belongs to another Seat", () => {
    const room = roomWithPending();
    const result = apply(room, 0, {
      type: "answerDecision",
      decisionId: "mimic-1-1-1",
      response: "pass",
      expectedVersion: room.version,
    });

    expect(result).toMatchObject({ ok: false, code: "not_your_turn" });
    expect(room.version).toBe(4);
    expect(room.game?.pendingDecisions).toHaveLength(2);
  });

  it("applies a pending Decision's default exactly once on its clock", () => {
    const room = roomWithPending();
    expect(applyDecisionTimeout(room, "extra-1-0-0", context())).toBe(true);

    expect(room.version).toBe(5);
    expect(room.game?.pendingDecisions?.map((decision) => decision.id)).toEqual(["mimic-1-1-1"]);
    // `pass` is the documented default, so no extra turn is granted.
    expect(room.game?.extraTurns).toEqual([]);

    expect(applyDecisionTimeout(room, "extra-1-0-0", context())).toBe(false);
    expect(room.version).toBe(5);
  });
});

describe("activated cards", () => {
  function withMonsters(
    game: GameState,
    patches: readonly { seat: number; patch: Record<string, unknown> }[],
  ): GameState {
    return {
      ...game,
      monsters: game.monsters.map((monster) => {
        const found = patches.find((candidate) => candidate.seat === monster.seat);
        return found === undefined ? monster : { ...monster, ...found.patch };
      }),
    };
  }

  it("heals another Monster with the target and amount on the wire", () => {
    const base = gameWith({ phase: "buying" });
    const game = withMonsters(base, [
      { seat: 0, patch: { keeps: ["card.healing-ray"], energy: 0 } },
      { seat: 1, patch: { life: 8, energy: 3 } },
    ]);
    const room = playingRoom(game);

    const result = apply(room, 0, {
      type: "activate",
      cardId: "card.healing-ray",
      targetSeat: 1,
      amount: 2,
      expectedVersion: room.version,
    });

    expect(result.ok).toBe(true);
    expect(room.version).toBe(5);
    const target = room.game?.monsters.find((monster) => monster.seat === 1);
    expect(target?.life).toBe(10);
    // The target paid the last 3 Energy it had.
    expect(target?.energy).toBe(0);
    expect(room.game?.monsters.find((monster) => monster.seat === 0)?.energy).toBe(3);
  });

  it("peeks with Made in a Lab and shows the card only to its owner", () => {
    const base = gameWith({ phase: "buying" });
    const game = withMonsters(base, [
      { seat: 0, patch: { keeps: ["card.made-in-a-lab"], energy: 5 } },
    ]);
    const room = playingRoom({
      ...game,
      shop: [null, null, null],
      deck: ["card.armor-plating", "card.heal"],
    });

    const result = apply(room, 0, {
      type: "activate",
      cardId: "card.made-in-a-lab",
      expectedVersion: room.version,
    });

    expect(result.ok).toBe(true);
    const owner = buildSnapshot(room, 0, 0, { pack: BASE_V2 });
    const other = buildSnapshot(room, 1, 0, { pack: BASE_V2 });
    expect(owner.you.private.peekedCardIds).toEqual(["card.armor-plating"]);
    expect(other.you.private.peekedCardIds).toEqual([]);
    expect(JSON.stringify(other.game)).not.toContain("card.armor-plating");
  });

  it("changes a die with Herd Culler and buys a Keep with Parasitic Tentacles", () => {
    const base = gameWith({
      phase: "awaitingRoll",
      rollsUsed: 1,
      dice: ["heart", "1", "1", "1", "1", "1"],
    });
    const dieGame = withMonsters(base, [{ seat: 0, patch: { keeps: ["card.herd-culler"] } }]);
    const dieRoom = playingRoom(dieGame);

    const changed = apply(dieRoom, 0, {
      type: "activate",
      cardId: "card.herd-culler",
      dieIndex: 0,
      expectedVersion: dieRoom.version,
    });
    expect(changed.ok).toBe(true);
    expect(dieRoom.game?.dice[0]).toBe("1");

    const buyBase = gameWith({ phase: "buying" });
    const buyGame = withMonsters(buyBase, [
      { seat: 0, patch: { keeps: ["card.parasitic-tentacles"], energy: 4 } },
      { seat: 1, patch: { keeps: ["card.armor-plating"], energy: 0 } },
    ]);
    const buyRoom = playingRoom(buyGame);
    const bought = apply(buyRoom, 0, {
      type: "activate",
      cardId: "card.parasitic-tentacles",
      targetSeat: 1,
      keepCardId: "card.armor-plating",
      expectedVersion: buyRoom.version,
    });

    expect(bought.ok).toBe(true);
    expect(buyRoom.game?.monsters.find((monster) => monster.seat === 0)?.keeps).toContain(
      "card.armor-plating",
    );
    expect(buyRoom.game?.monsters.find((monster) => monster.seat === 1)?.energy).toBe(4);
  });

  it("rejects an activation on another Seat's Turn, an unowned card, or too little Energy", () => {
    const base = gameWith({ phase: "buying" });
    const game = withMonsters(base, [{ seat: 0, patch: { keeps: ["card.wings"], energy: 1 } }]);
    const room = playingRoom(game);

    expect(
      apply(room, 1, {
        type: "activate",
        cardId: "card.wings",
        expectedVersion: room.version,
      }),
    ).toMatchObject({ ok: false, code: "not_your_turn" });
    expect(
      apply(room, 0, {
        type: "activate",
        cardId: "card.rapid-healing",
        expectedVersion: room.version,
      }),
    ).toMatchObject({ ok: false, code: "illegal_phase" });
    expect(
      apply(room, 0, {
        type: "activate",
        cardId: "card.wings",
        expectedVersion: room.version,
      }),
    ).toMatchObject({ ok: false, code: "illegal_purchase" });
    expect(room.version).toBe(4);
  });

  it("plays a payment activation (Wings) that shields the owner for the Turn", () => {
    const base = gameWith({ phase: "buying" });
    const game = withMonsters(base, [{ seat: 0, patch: { keeps: ["card.wings"], energy: 5 } }]);
    const room = playingRoom(game);

    const result = apply(room, 0, {
      type: "activate",
      cardId: "card.wings",
      expectedVersion: room.version,
    });

    expect(result.ok).toBe(true);
    expect(room.game?.shields).toEqual([0]);
    expect(room.game?.monsters.find((monster) => monster.seat === 0)?.energy).toBe(3);
  });
});

describe("Abandon", () => {
  it("runs the new Turn's start-of-turn work with the injected pack", () => {
    const base = gameWith({ phase: "awaitingRoll" }, 3);
    const game: GameState = {
      ...base,
      monsters: base.monsters.map((monster) => {
        if (monster.seat === 1) {
          return { ...monster, place: "city" as const, keeps: ["card.acid-attack"] };
        }
        return monster;
      }),
    };
    const room = playingRoom(game);
    const third = createEmptySeat();
    third.token = "tok_three";
    third.monsterId = "gigazaur";
    room.seats[2] = third;

    expect(applyAbandon(room, 0, "tok_host", context())).toBe(true);

    expect(room.game?.turn.seat).toBe(1);
    expect(room.game?.monsters.find((monster) => monster.seat === 1)?.vp).toBe(2);
    expect(room.game?.monsters.find((monster) => monster.seat === 2)?.life).toBe(9);
  });
});

describe("crown", () => {
  it("turns a 20 VP endTurn into lastResult and a lobby Room", () => {
    const base = gameWith({});
    const game = gameWith({
      phase: "buying",
      monsters: base.monsters.map((monster) =>
        monster.seat === 0 ? { ...monster, vp: 20 } : monster,
      ),
    });
    const room = playingRoom(game);
    room.decisionDeadlines.set("yield-1-0", "2026-11-30T12:00:30.000Z");
    const result = apply(room, 0, { type: "endTurn", expectedVersion: room.version });

    expect(result.ok).toBe(true);
    expect(room.phase).toBe("lobby");
    expect(room.game).toBeNull();
    expect(room.lastResult?.winnerSeat).toBe(0);
    expect(room.lastResult?.standings).toHaveLength(2);
    expect(room.decisionDeadlines.size).toBe(0);
    expect(room.seats.every((roomSeat) => !roomSeat.ready)).toBe(true);
    expect(room.version).toBe(5);
    // Claims survive the crown for the rematch.
    expect(room.seats[0]?.monsterId).toBeNull();
    expect(room.seats[1]?.monsterId).toBe("kraken");
  });
});
