import type {
  CardEffect,
  ContentPack,
  DecisionAnswer,
  DecisionResponse,
  Face,
  GameSeat,
  GameState,
  MonsterState,
  Rng,
} from "@kot/engine";
import { createGame, diceCount, step, throwsPerTurn, validateContentPack } from "@kot/engine";
import { describe, expect, it } from "vitest";
import { BASE_V2 } from "../src/index.js";

/**
 * One behavioural scenario per base-v2 card id. This table is deliberately
 * hand-written and exhaustive: the matrix test fails on a missing id, an extra
 * id, or a card whose implementation no longer resolves. Existing suites cover
 * the same cards in more depth; this file exists so a card can never be added
 * without a scenario and never be left silently inert.
 */

const PACK: ContentPack = BASE_V2;
const fixedRng: Rng = { nextInt: () => 0 };
const FACE_ORDER: readonly Face[] = ["1", "2", "3", "heart", "energy", "smash"];

function seats(count: number): GameSeat[] {
  return PACK.monsters.slice(0, count).map((monster, seat) => ({ seat, monsterId: monster.id }));
}

function game(count = 3): GameState {
  return createGame(seats(count), PACK, fixedRng);
}

function monster(game: GameState, seat: number): MonsterState {
  const found = game.monsters.find((candidate) => candidate.seat === seat);
  if (found === undefined) {
    throw new Error(`no Monster at seat ${seat}`);
  }
  return found;
}

function withMonster(game: GameState, seat: number, patch: Partial<MonsterState>): GameState {
  return {
    ...game,
    monsters: game.monsters.map((current) =>
      current.seat === seat ? { ...current, ...patch } : current,
    ),
  };
}

function shopping(cardIds: readonly string[], base: GameState = game(), energy = 30): GameState {
  const ordered = [
    ...cardIds,
    ...PACK.cards.map((card) => card.id).filter((id) => !cardIds.includes(id)),
  ];
  return {
    ...base,
    phase: "buying",
    dice: [],
    rollsUsed: 1,
    prompt: null,
    decisions: [],
    pendingDecisions: [],
    resume: [],
    yieldLeaves: [],
    yieldVacated: [],
    turn: { seat: 0, number: 1 },
    shop: [ordered[0] ?? null, ordered[1] ?? null, ordered[2] ?? null],
    deck: ordered.slice(3),
    discard: [],
    monsters: base.monsters.map((current) =>
      current.seat === 0 ? { ...current, energy } : current,
    ),
  };
}

function buy(game: GameState, slot = 0, energy?: number): GameState {
  return step(
    game,
    energy === undefined ? { type: "buy", seat: 0, slot } : { type: "buy", seat: 0, slot, energy },
    PACK,
    fixedRng,
  );
}

function endTurn(game: GameState, seat = game.turn.seat): GameState {
  return step(game, { type: "endTurn", seat }, PACK, fixedRng);
}

function scripted(faces: readonly Face[]): Rng {
  let index = 0;
  return {
    nextInt(maxExclusive) {
      const face = faces[index];
      index += 1;
      if (face === undefined) {
        throw new Error("scripted RNG exhausted");
      }
      const value = FACE_ORDER.indexOf(face);
      if (value < 0 || value >= maxExclusive) {
        throw new Error(`face ${face} is outside 0..${maxExclusive}`);
      }
      return value;
    },
  };
}

function roll(game: GameState, faces: readonly Face[]): GameState {
  return step(game, { type: "roll", seat: game.turn.seat, reroll: [] }, PACK, scripted(faces));
}

function reroll(game: GameState, indices: readonly number[], faces: readonly Face[]): GameState {
  return step(game, { type: "roll", seat: game.turn.seat, reroll: indices }, PACK, scripted(faces));
}

function commit(game: GameState, rng: Rng = fixedRng): GameState {
  return step(game, { type: "commitRoll", seat: game.turn.seat }, PACK, rng);
}

function answer(game: GameState, seat: number, choice: "stay" | "leave"): GameState {
  if (game.prompt === null) {
    throw new Error("no prompt to answer");
  }
  return step(
    game,
    { type: "answerPrompt", seat, promptId: game.prompt.id, choice },
    PACK,
    fixedRng,
  );
}

function decide(
  game: GameState,
  response: DecisionResponse = "accept",
  answerValue?: DecisionAnswer,
  rng: Rng = fixedRng,
): GameState {
  const decision = (game.pendingDecisions ?? [])[0];
  if (decision === undefined) {
    throw new Error("no pending Decision");
  }
  return step(
    game,
    {
      type: "answerDecision",
      seat: decision.seat,
      decisionId: decision.id,
      response,
      ...(answerValue === undefined ? {} : { answer: answerValue }),
    },
    PACK,
    rng,
  );
}

function activate(
  game: GameState,
  cardId: string,
  extra: {
    targetSeat?: number;
    dieIndex?: number;
    face?: Face;
    amount?: number;
    keepCardId?: string;
    buy?: boolean;
  } = {},
): GameState {
  return step(game, { type: "activate", seat: game.turn.seat, cardId, ...extra }, PACK, fixedRng);
}

/** Shop-buys the named card from a fresh three-player Game. */
function bought(cardId: string, base: GameState = game(), energy = 30): GameState {
  return buy(shopping([cardId], base, energy));
}

/** Puts the named Keep on Seat 0 without a purchase. */
function keeping(cardId: string, base: GameState = game()): GameState {
  return withMonster(base, 0, { keeps: [cardId] });
}

type Scenario = () => void;

const SCENARIOS: Record<string, Scenario> = {
  // Discard — 18 cards.
  "card.apartment-building": () => {
    const after = bought("card.apartment-building");
    expect(monster(after, 0).vp).toBe(3);
    expect(after.discard).toContain("card.apartment-building");
  },
  "card.commuter-train": () => {
    const after = bought("card.commuter-train");
    expect(monster(after, 0).vp).toBe(2);
    expect(after.discard).toContain("card.commuter-train");
  },
  "card.corner-store": () => {
    const after = bought("card.corner-store");
    expect(monster(after, 0).vp).toBe(1);
    expect(after.discard).toContain("card.corner-store");
  },
  "card.death-from-above": () => {
    let base = withMonster(game(5), 1, { place: "city" });
    base = withMonster(base, 2, { place: "bay" });
    const after = bought("card.death-from-above", base);
    expect(monster(after, 0).vp).toBe(3);
    expect(monster(after, 0).place).toBe("city");
    expect(monster(after, 1).place).toBe("outside");
    expect(monster(after, 2).place).toBe("outside");
  },
  "card.energize": () => {
    const after = bought("card.energize");
    expect(monster(after, 0).energy).toBe(31);
    expect(after.discard).toContain("card.energize");
  },
  "card.evacuation-orders-1": () => {
    let base = withMonster(game(3), 1, { vp: 6 });
    base = withMonster(base, 2, { vp: 2 });
    const after = bought("card.evacuation-orders-1", base);
    expect(monster(after, 1).vp).toBe(1);
    expect(monster(after, 2).vp).toBe(0);
    expect(after.discard).toContain("card.evacuation-orders-1");
  },
  "card.evacuation-orders-2": () => {
    let base = withMonster(game(3), 1, { vp: 6 });
    base = withMonster(base, 2, { vp: 2 });
    const after = bought("card.evacuation-orders-2", base);
    expect(monster(after, 1).vp).toBe(1);
    expect(monster(after, 2).vp).toBe(0);
    expect(after.discard).toContain("card.evacuation-orders-2");
  },
  "card.fire-blast": () => {
    let base = withMonster(game(3), 1, { place: "city" });
    base = withMonster(base, 2, { place: "outside" });
    const after = bought("card.fire-blast", base);
    expect(monster(after, 1).life).toBe(8);
    expect(monster(after, 2).life).toBe(8);
    expect(after.prompt).toBeNull();
  },
  "card.frenzy": () => {
    const after = bought("card.frenzy");
    expect(after.extraTurns).toEqual([{ seat: 0, dicePenalty: 0 }]);
    expect(after.discard).toContain("card.frenzy");
  },
  "card.gas-refinery": () => {
    const after = bought("card.gas-refinery");
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 1).life).toBe(7);
    expect(monster(after, 2).life).toBe(7);
  },
  "card.heal": () => {
    const after = bought("card.heal", withMonster(game(), 0, { life: 6 }));
    expect(monster(after, 0).life).toBe(8);
  },
  "card.high-altitude-bombing": () => {
    const after = bought("card.high-altitude-bombing");
    expect(monster(after, 0).life).toBe(7);
    expect(monster(after, 1).life).toBe(7);
    expect(monster(after, 2).life).toBe(7);
    expect(after.discard).toContain("card.high-altitude-bombing");
  },
  "card.jet-fighters": () => {
    const after = bought("card.jet-fighters");
    expect(monster(after, 0).vp).toBe(5);
    expect(monster(after, 0).life).toBe(6);
  },
  "card.national-guard": () => {
    const after = bought("card.national-guard");
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 0).life).toBe(8);
  },
  "card.nuclear-power-plant": () => {
    const after = bought("card.nuclear-power-plant", withMonster(game(), 0, { life: 5 }));
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 0).life).toBe(8);
  },
  "card.skyscraper": () => {
    expect(monster(bought("card.skyscraper"), 0).vp).toBe(4);
  },
  "card.tanks": () => {
    const after = bought("card.tanks");
    expect(monster(after, 0).vp).toBe(4);
    expect(monster(after, 0).life).toBe(7);
  },
  "card.vast-storm": () => {
    let base = withMonster(game(3), 1, { energy: 5 });
    base = withMonster(base, 2, { energy: 1 });
    const after = bought("card.vast-storm", base);
    expect(monster(after, 0).vp).toBe(2);
    expect(monster(after, 1).energy).toBe(3);
    expect(monster(after, 2).energy).toBe(1);
  },

  // Keep — 48 cards.
  "card.acid-attack": () => {
    let state = keeping("card.acid-attack");
    state = withMonster(state, 1, { place: "city" });
    state = { ...state, phase: "buying" };
    state = endTurn(state, 0);
    state = { ...state, phase: "buying" };
    state = endTurn(state, 1);
    state = { ...state, phase: "buying" };
    state = endTurn(state, 2);
    expect(monster(state, 1).life).toBe(9);
  },
  "card.alien-metabolism": () => {
    const base = shopping(["card.alien-metabolism", "card.solar-powered"], game(), 3);
    const afterMetabolism = buy(base);
    expect(monster(afterMetabolism, 0).energy).toBe(0);
    const afterCheap = buy(withMonster(afterMetabolism, 0, { energy: 2 }), 1);
    expect(monster(afterCheap, 0).energy).toBe(1);
  },
  "card.alpha-monster": () => {
    let state = keeping("card.alpha-monster");
    state = withMonster(state, 1, { place: "city" });
    state = commit(roll(state, ["smash", "1", "1", "2", "heart", "energy"]));
    expect(monster(state, 0).vp).toBe(1);
  },
  "card.armor-plating": () => {
    const base = withMonster(game(3), 1, { keeps: ["card.armor-plating"] });
    const after = bought("card.fire-blast", base);
    expect(monster(after, 1).life).toBe(9);
    expect(monster(after, 2).life).toBe(8);
  },
  "card.background-dweller": () => {
    let state = bought("card.background-dweller");
    state = {
      ...state,
      phase: "awaitingRoll",
      rollsUsed: 1,
      dice: ["3", "3", "3", "1", "1", "1"],
      shop: [null, null, null],
    };
    state = reroll(state, [0, 1, 2], ["2", "2", "2"]);
    expect(state.rollsUsed).toBe(1);
    expect(state.dice).toEqual(["2", "2", "2", "1", "1", "1"]);
  },
  "card.burrowing": () => {
    let state = keeping("card.burrowing");
    state = withMonster(state, 0, { place: "city" });
    state = commit(roll(state, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(state, 1).life).toBe(8);
  },
  "card.camouflage": () => {
    let state = withMonster(game(3), 0, {
      place: "city",
      keeps: ["card.camouflage"],
    });
    state = { ...state, turn: { seat: 1, number: 2 } };
    state = roll(state, ["smash", "smash", "1", "1", "1", "1"]);
    state = commit(state, scripted(["heart", "heart"]));
    expect(monster(state, 0).life).toBe(10);
  },
  "card.complete-destruction": () => {
    const state = commit(
      roll(keeping("card.complete-destruction"), ["1", "2", "3", "heart", "energy", "smash"]),
    );
    expect(monster(state, 0).vp).toBe(10);
  },
  "card.dedicated-news-team": () => {
    expect(monster(bought("card.dedicated-news-team"), 0).vp).toBe(1);
  },
  "card.eater-of-the-dead": () => {
    let state = keeping("card.eater-of-the-dead");
    state = withMonster(state, 1, { place: "city", life: 1 });
    state = commit(roll(state, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(state, 1).eliminated).toBe(true);
    expect(monster(state, 0).vp).toBe(7);
  },
  "card.energy-hoarder": () => {
    let state = bought("card.energy-hoarder", game(), 15);
    expect(monster(state, 0).energy).toBe(12);
    state = endTurn(state, 0);
    expect(monster(state, 0).vp).toBe(2);
  },
  "card.even-bigger": () => {
    const after = bought("card.even-bigger", withMonster(game(), 0, { life: 8 }));
    expect(monster(after, 0).maxLife).toBe(12);
    expect(monster(after, 0).life).toBe(10);
  },
  "card.extra-head-1": () => {
    const after = bought("card.extra-head-1");
    expect(diceCount(after, 0, PACK)).toBe(7);
  },
  "card.extra-head-2": () => {
    const after = bought("card.extra-head-2");
    expect(diceCount(after, 0, PACK)).toBe(7);
    expect(monster(after, 0).keeps).toContain("card.extra-head-2");
  },
  "card.fire-breathing": () => {
    let state = keeping("card.fire-breathing");
    state = withMonster(state, 2, { place: "city" });
    state = commit(roll(state, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(state, 1).life).toBe(9);
    expect(monster(state, 2).life).toBe(7);
  },
  "card.freeze-time": () => {
    let state = commit(roll(keeping("card.freeze-time"), ["1", "1", "1", "1", "1", "1"]));
    expect(state.pendingDecisions?.[0]?.kind).toBe("extraTurn");
    state = decide(state, "accept");
    expect(state.extraTurns).toEqual([{ seat: 0, dicePenalty: 1 }]);
  },
  "card.friend-of-children": () => {
    const state = commit(
      roll(keeping("card.friend-of-children"), ["energy", "energy", "1", "1", "1", "1"]),
    );
    expect(monster(state, 0).energy).toBe(3);
  },
  "card.giant-brain": () => {
    expect(throwsPerTurn(bought("card.giant-brain"), 0, PACK)).toBe(4);
  },
  "card.gourmet": () => {
    const state = commit(
      roll(keeping("card.gourmet"), ["1", "1", "1", "heart", "energy", "smash"]),
    );
    expect(monster(state, 0).vp).toBe(4);
  },
  "card.healing-ray": () => {
    let state = keeping("card.healing-ray");
    state = withMonster(state, 1, { life: 5, energy: 10 });
    state = { ...state, phase: "buying" };
    state = activate(state, "card.healing-ray", { targetSeat: 1, amount: 2 });
    expect(monster(state, 1).life).toBe(7);
    expect(monster(state, 1).energy).toBe(6);
    expect(monster(state, 0).energy).toBe(4);
  },
  "card.herbivore": () => {
    const state = endTurn({ ...keeping("card.herbivore"), phase: "buying" }, 0);
    expect(monster(state, 0).vp).toBe(1);
  },
  "card.herd-culler": () => {
    let state = keeping("card.herd-culler");
    state = {
      ...state,
      phase: "awaitingRoll",
      dice: ["heart", "1", "1", "1", "1", "1"],
      rollsUsed: 1,
    };
    state = activate(state, "card.herd-culler", { dieIndex: 0 });
    expect(state.dice[0]).toBe("1");
    expect(activate(state, "card.herd-culler", { dieIndex: 0 })).toBe(state);
  },
  "card.it-has-a-child": () => {
    let state = withMonster(game(3), 0, {
      life: 1,
      vp: 7,
      energy: 4,
      place: "city",
      keeps: ["card.it-has-a-child"],
    });
    state = { ...state, turn: { seat: 1, number: 2 } };
    state = commit(roll(state, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(state, 0).eliminated).toBe(false);
    expect(monster(state, 0).life).toBe(10);
    expect(monster(state, 0).vp).toBe(0);
    expect(state.discard).toContain("card.it-has-a-child");
  },
  "card.jets": () => {
    let state = withMonster(game(3), 0, { keeps: ["card.jets"], place: "city" });
    state = { ...state, turn: { seat: 1, number: 2 } };
    state = commit(roll(state, ["smash", "smash", "1", "1", "1", "1"]));
    expect(state.prompt).toMatchObject({ seat: 0, wounds: 2 });
    expect(monster(state, 0).life).toBe(10);
    state = answer(state, 0, "leave");
    expect(monster(state, 0).life).toBe(10);
    expect(monster(state, 0).place).toBe("outside");
  },
  "card.made-in-a-lab": () => {
    let state = withMonster(game(3), 0, { keeps: ["card.made-in-a-lab"], energy: 10 });
    state = { ...state, phase: "buying", shop: [null, null, null], deck: ["card.even-bigger"] };
    state = activate(state, "card.made-in-a-lab");
    expect(state.peeked?.cardId).toBe("card.even-bigger");
    expect(state.deck).toEqual(["card.even-bigger"]);
    state = activate({ ...state, phase: "buying", peeked: null }, "card.made-in-a-lab", {
      buy: true,
    });
    expect(monster(state, 0).keeps).toContain("card.even-bigger");
  },
  "card.metamorph": () => {
    let state = withMonster(game(3), 0, {
      keeps: ["card.metamorph", "card.even-bigger"],
      energy: 0,
    });
    state = { ...state, phase: "buying" };
    state = endTurn(state, 0);
    expect(state.pendingDecisions?.[0]?.kind).toBe("choice");
    state = decide(state, "accept", { cardIds: ["card.even-bigger"] });
    expect(monster(state, 0).energy).toBe(4);
    expect(state.discard).toContain("card.even-bigger");
  },
  "card.mimic": () => {
    let state = withMonster(game(3), 1, { keeps: ["card.spiked-tail"] });
    state = bought("card.mimic", state, 20);
    expect(state.pendingDecisions?.[0]?.kind).toBe("mimic");
    state = decide(state, "accept", { cardId: "card.spiked-tail" });
    expect(monster(state, 0).mimic).toEqual({ cardId: "card.spiked-tail", seat: 1 });
  },
  "card.battery-monster": () => {
    const state = buy(shopping(["card.battery-monster"], game(2)), 0, 2);
    expect(monster(state, 0).energy).toBe(25);
    expect(monster(state, 0).energyBank).toEqual({
      cardId: "card.battery-monster",
      energy: 4,
      perTurn: 2,
    });
  },
  "card.nova-breath": () => {
    let state = keeping("card.nova-breath");
    state = withMonster(state, 1, { place: "city" });
    state = withMonster(state, 2, { place: "outside" });
    state = commit(roll(state, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(state, 1).life).toBe(8);
    expect(monster(state, 2).life).toBe(8);
  },
  "card.omnivore": () => {
    let state = commit(roll(keeping("card.omnivore"), ["1", "2", "3", "heart", "energy", "smash"]));
    expect(state.pendingDecisions?.[0]?.kind).toBe("choice");
    state = decide(state, "accept");
    expect(monster(state, 0).vp).toBe(3);
  },
  "card.opportunist": () => {
    let state = withMonster(game(3), 1, { keeps: ["card.opportunist"], energy: 5 });
    state = shopping(["card.corner-store"], state, 20);
    state = { ...state, deck: ["card.even-bigger"] };
    state = buy(state);
    expect(state.pendingDecisions?.[0]?.seat).toBe(1);
    state = decide(state, "accept", { cardId: "card.even-bigger" });
    expect(monster(state, 1).keeps).toContain("card.even-bigger");
  },
  "card.parasitic-tentacles": () => {
    let state = withMonster(game(3), 1, { keeps: ["card.even-bigger"] });
    state = withMonster(state, 0, { keeps: ["card.parasitic-tentacles"], energy: 10 });
    state = { ...state, phase: "buying" };
    state = activate(state, "card.parasitic-tentacles", {
      targetSeat: 1,
      keepCardId: "card.even-bigger",
    });
    expect(monster(state, 0).keeps).toContain("card.even-bigger");
    expect(monster(state, 1).keeps).toEqual([]);
    expect(monster(state, 1).energy).toBe(4);
  },
  "card.plot-twist": () => {
    let state = withMonster(game(3), 0, { keeps: ["card.plot-twist"], energy: 0 });
    state = {
      ...state,
      phase: "awaitingRoll",
      dice: ["heart", "1", "1", "1", "1", "1"],
      rollsUsed: 1,
    };
    state = activate(state, "card.plot-twist", { dieIndex: 0, face: "energy" });
    expect(state.dice[0]).toBe("energy");
    expect(monster(state, 0).keeps).toEqual([]);
    expect(state.discard).toContain("card.plot-twist");
  },
  "card.poison-quills": () => {
    const state = commit(roll(keeping("card.poison-quills"), ["2", "2", "2", "1", "1", "1"]));
    expect(monster(state, 1).life).toBe(8);
    expect(monster(state, 2).life).toBe(8);
  },
  "card.poison-spit": () => {
    let state = keeping("card.poison-spit");
    state = withMonster(state, 1, { place: "city" });
    state = commit(roll(state, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(state, 1).tokens?.poison).toBe(1);
  },
  "card.psychic-probe": () => {
    let kept = withMonster(game(3), 1, { keeps: ["card.psychic-probe"] });
    kept = roll(kept, ["smash", "1", "1", "1", "1", "1"]);
    kept = commit(kept);
    kept = decide(kept, "accept", { dieIndex: 0 }, scripted(["1"]));
    expect(monster(kept, 1).keeps).toEqual(["card.psychic-probe"]);

    let heart = withMonster(game(3), 1, { keeps: ["card.psychic-probe"] });
    heart = roll(heart, ["smash", "1", "1", "1", "1", "1"]);
    heart = commit(heart);
    heart = decide(heart, "accept", { dieIndex: 1 }, scripted(["heart"]));
    expect(heart.dice[1]).toBe("heart");
    expect(monster(heart, 1).keeps).toEqual([]);
    expect(heart.discard).toContain("card.psychic-probe");
  },
  "card.rapid-healing": () => {
    let state = withMonster(game(3), 0, {
      keeps: ["card.rapid-healing"],
      energy: 5,
      life: 5,
    });
    state = { ...state, phase: "buying" };
    state = activate(state, "card.rapid-healing");
    expect(monster(state, 0).life).toBe(6);
    expect(monster(state, 0).energy).toBe(3);
  },
  "card.regeneration": () => {
    let state = withMonster(game(3), 0, { keeps: ["card.regeneration"], life: 5 });
    state = commit(roll(state, ["heart", "heart", "1", "1", "1", "1"]));
    expect(monster(state, 0).life).toBe(8);
  },
  "card.rooting-for-the-underdog": () => {
    let state = keeping("card.rooting-for-the-underdog");
    state = withMonster(state, 2, { vp: 5 });
    state = { ...state, phase: "buying" };
    state = endTurn(state, 0);
    expect(monster(state, 0).vp).toBe(1);
  },
  "card.shrink-ray": () => {
    let state = keeping("card.shrink-ray");
    state = withMonster(state, 1, { place: "city" });
    state = commit(roll(state, ["smash", "1", "1", "1", "1", "1"]));
    expect(monster(state, 1).tokens?.shrink).toBe(1);
    expect(diceCount(state, 1, PACK)).toBe(5);
  },
  "card.smoke-cloud": () => {
    let state = bought("card.smoke-cloud");
    expect(monster(state, 0).tokens?.smoke).toBe(3);
    state = { ...state, phase: "awaitingRoll", dice: ["1", "1", "1", "1", "1", "1"], rollsUsed: 3 };
    for (let index = 0; index < 3; index += 1) {
      state = step(state, { type: "roll", seat: 0, reroll: [0] }, PACK, scripted(["heart"]));
    }
    expect(monster(state, 0).tokens?.smoke).toBe(0);
    expect(monster(state, 0).keeps).toEqual([]);
    expect(state.discard).toContain("card.smoke-cloud");
  },
  "card.solar-powered": () => {
    const after = bought("card.solar-powered", game(), 2);
    expect(monster(after, 0).energy).toBe(0);
    expect(monster(endTurn(after, 0), 0).energy).toBe(1);
  },
  "card.spiked-tail": () => {
    let state = keeping("card.spiked-tail");
    state = withMonster(state, 1, { place: "city" });
    state = commit(roll(state, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(state, 1).life).toBe(7);
  },
  "card.stretchy": () => {
    let state = withMonster(game(3), 0, { keeps: ["card.stretchy"], energy: 5 });
    state = {
      ...state,
      phase: "awaitingRoll",
      dice: ["heart", "1", "1", "1", "1", "1"],
      rollsUsed: 1,
    };
    state = activate(state, "card.stretchy", { dieIndex: 0, face: "smash" });
    expect(state.dice[0]).toBe("smash");
    expect(monster(state, 0).energy).toBe(3);
  },
  "card.energy-drink": () => {
    let state = withMonster(game(3), 0, { keeps: ["card.energy-drink"], energy: 5 });
    state = { ...state, phase: "buying" };
    state = activate(state, "card.energy-drink");
    expect(throwsPerTurn(state, 0, PACK)).toBe(4);
    expect(monster(state, 0).energy).toBe(4);
  },
  "card.urbavore": () => {
    let state = withMonster(game(3), 0, { keeps: ["card.urbavore"], place: "city" });
    state = { ...state, phase: "buying" };
    state = endTurn(state, 0);
    state = { ...state, phase: "buying" };
    state = endTurn(state, 1);
    state = { ...state, phase: "buying" };
    state = endTurn(state, 2);
    expect(monster(state, 0).vp).toBe(3);
  },
  "card.were-only-making-it-stronger": () => {
    let state = withMonster(game(3), 0, {
      keeps: ["card.were-only-making-it-stronger"],
      place: "city",
    });
    state = { ...state, turn: { seat: 1, number: 2 } };
    state = commit(roll(state, ["smash", "smash", "1", "1", "1", "1"]));
    expect(monster(state, 0).energy).toBe(1);
  },
  "card.wings": () => {
    let state = withMonster(game(3), 0, { keeps: ["card.wings"], energy: 5 });
    state = { ...state, phase: "buying" };
    state = activate(state, "card.wings");
    expect(state.shields).toContain(0);
    expect(monster(state, 0).energy).toBe(3);
  },
};

/** The card ids the matrix has no scenario for. Used by the gate itself. */
function scenarioGaps(
  cardIds: readonly string[],
  scenarios: Readonly<Record<string, Scenario>>,
): string[] {
  return cardIds.filter((id) => scenarios[id] === undefined);
}

describe("base-v2 per-card scenario matrix", () => {
  it("has exactly one scenario for every card id", () => {
    const scenarioIds = Object.keys(SCENARIOS).sort();
    const cardIds = PACK.cards.map((card) => card.id).sort();
    expect(scenarioIds).toEqual(cardIds);
    expect(scenarioIds).toHaveLength(66);
  });

  it("fails on a gap: every card id without a scenario is reported", () => {
    const cardIds = PACK.cards.map((card) => card.id);
    const first = cardIds[0];
    if (first === undefined) {
      throw new Error("the pack has no cards");
    }
    const withGap: Record<string, Scenario> = { ...SCENARIOS };
    delete withGap[first];
    expect(scenarioGaps(cardIds, withGap)).toEqual([first]);
  });

  for (const card of PACK.cards) {
    it(`${card.id} (${card.name ?? card.id}) resolves its scenario`, () => {
      const scenario = SCENARIOS[card.id];
      if (scenario === undefined) {
        throw new Error(`no scenario for ${card.id}`);
      }
      scenario();
    });
  }

  it("gives every card a resolvable trigger, effect, activated, token, or special", () => {
    expect(() => validateContentPack(PACK)).not.toThrow();
    const implementations = (card: (typeof PACK.cards)[number]): string[] => {
      const kinds = new Set<string>();
      const visit = (effects: readonly CardEffect[]): void => {
        for (const effect of effects) {
          if (effect.type === "trigger") {
            kinds.add("trigger");
            visit(effect.effects);
          } else if (effect.type === "activated") {
            kinds.add("activated");
            visit(effect.effects);
          } else if (effect.type === "token") {
            kinds.add("token");
          } else if (effect.type === "special") {
            kinds.add("special");
          } else {
            kinds.add("effect");
          }
        }
      };
      visit(card.effects);
      return [...kinds];
    };
    for (const card of PACK.cards) {
      expect(implementations(card), `${card.id} has no resolvable implementation`).not.toHaveLength(
        0,
      );
    }
  });
});
