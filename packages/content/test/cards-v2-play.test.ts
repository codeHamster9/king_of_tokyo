import type { Command, ContentPack, GameState } from "@kot/engine";
import { createGame, createSeededRng, step } from "@kot/engine";
import { expect, it } from "vitest";
import { BASE_V2 } from "../src/index.js";

const PACK: ContentPack = BASE_V2;
const MONSTERS = PACK.monsters.map((monster) => monster.id);

function commandFor(game: GameState, index: number): Command | null {
  const pending = game.pendingDecisions ?? [];
  if (pending.length > 0) {
    const decision = pending[index % pending.length];
    if (decision === undefined) {
      return null;
    }
    const answer = (() => {
      switch (decision.kind) {
        case "choice":
          switch (decision.payload.choice) {
            case "targetDie":
              return game.dice.length === 0
                ? undefined
                : { dieIndex: index % game.dice.length, face: "smash" as const };
            case "targetMonster": {
              const seat = decision.payload.options[0];
              return seat === undefined ? undefined : { seat: Number(seat), amount: 2 };
            }
            case "buyRevealed": {
              const cardId = decision.payload.options[0];
              return cardId === undefined ? undefined : { cardId };
            }
            case "discardKeep": {
              const cardIds = decision.payload.options.slice(0, 1);
              return cardIds.length === 0 ? undefined : { cardIds };
            }
            default:
              return undefined;
          }
        case "mimic": {
          const cardId = decision.payload.options[0];
          return cardId === undefined ? undefined : { cardId };
        }
        default:
          return undefined;
      }
    })();
    return {
      type: "answerDecision",
      seat: decision.seat,
      decisionId: decision.id,
      response: index % 4 === 0 ? "pass" : "accept",
      ...(answer === undefined ? {} : { answer }),
    };
  }

  switch (game.phase) {
    case "awaitingRoll": {
      if (game.rollsUsed === 0) {
        return { type: "roll", seat: game.turn.seat, reroll: [] };
      }
      const acting = game.monsters.find((monster) => monster.seat === game.turn.seat);
      const keep = acting?.keeps[index % Math.max(1, acting.keeps.length)];
      if (keep !== undefined && index % 7 === 0) {
        const target = game.monsters.find(
          (monster) => !monster.eliminated && monster.seat !== game.turn.seat,
        );
        const targetKeep = target?.keeps[0];
        return {
          type: "activate",
          seat: game.turn.seat,
          cardId: keep,
          dieIndex: game.dice.length === 0 ? 0 : index % game.dice.length,
          face: "smash",
          amount: 1,
          ...(target === undefined
            ? {}
            : {
                targetSeat: target.seat,
                ...(targetKeep === undefined ? {} : { keepCardId: targetKeep }),
              }),
        };
      }
      if (game.rollsUsed >= 3 || index % 2 === 0) {
        return { type: "commitRoll", seat: game.turn.seat };
      }
      const size = game.dice.length;
      return size === 0
        ? { type: "commitRoll", seat: game.turn.seat }
        : { type: "roll", seat: game.turn.seat, reroll: [index % size] };
    }
    case "awaitingYield": {
      const first = (game.decisions ?? [])[0];
      return first === undefined
        ? null
        : {
            type: "answerDecision",
            seat: first.seat,
            decisionId: first.id,
            response: index % 3 === 0 ? "leave" : "stay",
          };
    }
    case "buying": {
      const slot = game.shop.findIndex((card) => card !== null);
      if (slot >= 0 && index % 3 !== 0) {
        return { type: "buy", seat: game.turn.seat, slot };
      }
      if (index % 11 === 0) {
        return { type: "sweep", seat: game.turn.seat };
      }
      const acting = game.monsters.find((monster) => monster.seat === game.turn.seat);
      const keep = acting?.keeps[index % Math.max(1, acting.keeps.length)];
      const target = game.monsters.find(
        (monster) =>
          !monster.eliminated && monster.seat !== game.turn.seat && monster.keeps.length > 0,
      );
      const targetKeep = target?.keeps[0];
      if (
        keep !== undefined &&
        target !== undefined &&
        targetKeep !== undefined &&
        index % 5 === 0
      ) {
        return {
          type: "activate",
          seat: game.turn.seat,
          cardId: keep,
          targetSeat: target.seat,
          keepCardId: targetKeep,
        };
      }
      return { type: "endTurn", seat: game.turn.seat };
    }
    case "ended":
      return null;
  }
}

function conserved(game: GameState): void {
  const kept = game.monsters.reduce((count, monster) => count + monster.keeps.length, 0);
  const shop = game.shop.filter((card) => card !== null).length;
  expect(game.deck.length + shop + game.discard.length + kept).toBe(PACK.cards.length);
}

it("plays every base-v2 card without throwing or losing a card", () => {
  for (let seed = 0; seed < 12; seed += 1) {
    const count = 2 + (seed % 5);
    let game = createGame(
      MONSTERS.slice(0, count).map((monsterId, seat) => ({ seat, monsterId })),
      PACK,
      createSeededRng(seed + 1),
    );
    const rng = createSeededRng(seed * 7919 + 13);
    for (let index = 0; index < 300; index += 1) {
      const command = commandFor(game, index);
      if (command === null) {
        break;
      }
      game = step(game, command, PACK, rng);
      conserved(game);
      if (game.phase === "ended") {
        break;
      }
    }
  }
});
