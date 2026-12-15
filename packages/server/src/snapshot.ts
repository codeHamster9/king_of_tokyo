import type {
  ContentPack,
  Decision as EngineDecision,
  PendingDecision as EnginePendingDecision,
  GameState,
} from "@kot/engine";
import { diceCount, effectiveCardCost, throwsPerTurn } from "@kot/engine";
import {
  CONTENT_PACK,
  type DecisionResponse,
  type GameView,
  type MonsterView,
  type ResultView,
  type RoomView,
  type Snapshot,
  type Decision as WireDecision,
  type YouView,
} from "@kot/protocol";
import type { Room } from "./rooms.js";
import { seatIsConnected } from "./rooms.js";

export interface SnapshotOptions {
  /** The same pack the Game was created from; needed for display values. */
  pack: ContentPack;
}

type ActiveGame = GameState & { phase: "awaitingRoll" | "awaitingYield" | "buying" };

function isActiveGame(game: GameState | null): game is ActiveGame {
  return game !== null && game.phase !== "ended";
}

/**
 * Copies the public projection, omits the deck, and adds one viewer's `you`
 * block (docs/protocol.md § Redaction). The deck order never crosses this
 * function; a Decision's deadline comes from the Room's policy clock and the
 * viewer's hidden knowledge only from `you.private`.
 */
export function buildSnapshot(
  room: Room,
  viewerSeat: number,
  now: number,
  options: SnapshotOptions,
): Snapshot {
  const game = isActiveGame(room.game) ? room.game : null;
  const serverTime = new Date(now).toISOString();

  return {
    version: room.version,
    serverTime,
    // The pack the Game was actually created with (a fixture in tests), with
    // the production id as the lobby fallback.
    contentPack: room.game?.contentPack ?? CONTENT_PACK,
    room: buildRoomView(room),
    game: game === null ? null : buildGameView(game, room, serverTime, options),
    you: buildYouView(room, game, viewerSeat),
  };
}

function buildRoomView(room: Room): RoomView {
  return {
    code: room.code,
    phase: room.phase,
    hostSeat: room.hostSeat,
    gameNumber: room.gameNumber,
    seats: room.seats.map((seat, index) => ({
      seat: index,
      occupied: seat.token !== null,
      monsterId: seat.monsterId,
      ready: seat.ready,
      connected: seatIsConnected(seat),
    })),
    lastResult: room.lastResult === null ? null : buildResultView(room.lastResult),
  };
}

function buildResultView(result: NonNullable<Room["lastResult"]>): ResultView {
  return {
    winnerSeat: result.winnerSeat,
    standings: result.standings.map((standing) => ({
      seat: standing.seat,
      monsterId: standing.monsterId,
      vp: standing.vp,
      life: standing.life,
      eliminated: standing.eliminated,
    })),
  };
}

function buildGameView(
  game: ActiveGame,
  room: Room,
  serverTime: string,
  options: SnapshotOptions,
): GameView {
  const actingSeat = game.turn.seat;
  return {
    phase: game.phase,
    firstSeat: game.firstSeat,
    turn: {
      seat: actingSeat,
      number: game.turn.number,
      dicePenalty: game.turn.dicePenalty ?? 0,
    },
    monsters: game.monsters.map(buildMonsterView),
    dice: [...game.dice],
    diceCount: diceCount(game, actingSeat, options.pack),
    rollsUsed: game.rollsUsed,
    throwsPerTurn: throwsPerTurn(game, actingSeat, options.pack),
    decisions: [
      ...(game.decisions ?? []).map((decision) => buildDecisionView(decision, room, serverTime)),
      ...(game.pendingDecisions ?? [])
        .filter(isWirePendingDecision)
        .map((decision) => buildPendingDecisionView(decision, room, serverTime)),
    ],
    extraTurns: (game.extraTurns ?? []).map((grant) => ({
      seat: grant.seat,
      dicePenalty: grant.dicePenalty,
    })),
    shields: [...(game.shields ?? [])],
    shop: [...game.shop],
    shopCosts: game.shop.map((cardId) =>
      cardId === null ? null : effectiveCardCost(game, actingSeat, cardId, options.pack),
    ),
    deckCount: game.deck.length,
    discard: [...game.discard],
  };
}

function buildDecisionView(decision: EngineDecision, room: Room, serverTime: string): WireDecision {
  return {
    id: decision.id,
    seat: decision.seat,
    kind: decision.kind,
    // Policy owns the deadline; never re-derive the 30 s rule here.
    deadline: room.decisionDeadlines.get(decision.id) ?? serverTime,
    payload: {
      attack: decision.attack,
      wounds: decision.wounds,
      place: decision.place,
    },
    responses: ["stay", "leave"],
  };
}

/**
 * A v2.1 pause maps straight onto the wire union. `reaction` is reserved by
 * ADR-0026 and has no wire kind yet; the engine never pushes one, so filtering
 * it here cannot hide a live pause.
 */
function buildPendingDecisionView(
  decision: Exclude<EnginePendingDecision, { kind: "reaction" }>,
  room: Room,
  serverTime: string,
): WireDecision {
  const base = {
    id: decision.id,
    seat: decision.seat,
    deadline: room.decisionDeadlines.get(decision.id) ?? serverTime,
    responses: [...decision.responses] as DecisionResponse[],
  };

  switch (decision.kind) {
    case "choice":
      return {
        ...base,
        kind: "choice",
        payload: {
          event: decision.payload.event,
          cardId: decision.payload.cardId,
          triggerIndex: decision.payload.triggerIndex,
          source: decision.payload.source,
          choice: decision.payload.choice,
          options: [...decision.payload.options],
          ...(decision.payload.slot === undefined ? {} : { slot: decision.payload.slot }),
        },
      };
    case "mimic":
      return {
        ...base,
        kind: "mimic",
        payload: {
          source: decision.payload.source,
          options: [...decision.payload.options],
          cost: decision.payload.cost,
        },
      };
    case "extraTurn":
      return {
        ...base,
        kind: "extraTurn",
        payload: {
          source: decision.payload.source,
          dicePenalty: decision.payload.dicePenalty,
          cardId: decision.payload.cardId,
        },
      };
  }
}

function buildMonsterView(monster: GameState["monsters"][number]): MonsterView {
  const tokens = monster.tokens ?? { poison: 0, shrink: 0, smoke: 0 };
  return {
    seat: monster.seat,
    monsterId: monster.monsterId,
    life: monster.life,
    maxLife: monster.maxLife,
    vp: monster.vp,
    energy: monster.energy,
    place: monster.place,
    keeps: [...monster.keeps],
    // Tokens and a Mimic copy are public state (ADR-0026).
    tokens: { poison: tokens.poison, shrink: tokens.shrink, smoke: tokens.smoke },
    mimic: monster.mimic === undefined ? null : { ...monster.mimic },
    eliminated: monster.eliminated,
  };
}

function buildYouView(room: Room, game: GameState | null, viewerSeat: number): YouView {
  const yields = game?.decisions ?? [];
  const pending = game?.pendingDecisions ?? [];
  const peeked = game?.peeked;
  return {
    seat: viewerSeat,
    isHost: room.hostSeat === viewerSeat,
    isYourTurn: game !== null && game.turn.seat === viewerSeat,
    canAnswerDecision:
      yields.some((decision) => decision.seat === viewerSeat) ||
      pending.some((decision) => decision.seat === viewerSeat),
    // Hidden knowledge never leaves its owner (ADR-0019, ADR-0023).
    private: {
      peekedCardIds:
        peeked !== null && peeked !== undefined && peeked.seat === viewerSeat
          ? [peeked.cardId]
          : [],
    },
  };
}

function isWirePendingDecision(
  decision: EnginePendingDecision,
): decision is Exclude<EnginePendingDecision, { kind: "reaction" }> {
  return decision.kind !== "reaction";
}
