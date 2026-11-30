import type { ContentPack } from "@kot/engine";
import { diceCount, effectiveCardCost, type GameState, throwsPerTurn } from "@kot/engine";
import type { GameView, MonsterView, ResultView, RoomView, Snapshot } from "@kot/protocol";
import type { Room } from "./rooms.js";
import { seatIsConnected } from "./rooms.js";

export interface SnapshotOptions {
  contentPack: string;
  /** The same pack the Game was created from; needed for display values. */
  pack: ContentPack;
}

type ActiveGame = GameState & { phase: "awaitingRoll" | "awaitingYield" | "buying" };

function isActiveGame(game: GameState | null): game is ActiveGame {
  return game !== null && game.phase !== "ended";
}

/**
 * Copies the public projection, omits the deck, and adds one viewer's `you`
 * block (docs/protocol.md § Redaction). The deck order and Tokens never cross
 * this function.
 */
export function buildSnapshot(
  room: Room,
  viewerSeat: number,
  now: number,
  options: SnapshotOptions,
): Snapshot {
  const game = isActiveGame(room.game) ? room.game : null;

  return {
    version: room.version,
    serverTime: new Date(now).toISOString(),
    contentPack: room.game?.contentPack ?? options.contentPack,
    room: buildRoomView(room),
    game: game === null ? null : buildGameView(game, room, now, options),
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
  now: number,
  options: SnapshotOptions,
): GameView {
  const prompt =
    game.prompt === null
      ? null
      : {
          id: game.prompt.id,
          seat: game.prompt.seat,
          kind: game.prompt.kind,
          // Policy owns the deadline; never re-derive the 30 s rule here.
          deadline: room.promptDeadline ?? new Date(now).toISOString(),
          attack: game.prompt.attack,
          wounds: game.prompt.wounds,
        };

  const actingSeat = game.turn.seat;
  return {
    phase: game.phase,
    firstSeat: game.firstSeat,
    turn: { seat: actingSeat, number: game.turn.number },
    monsters: game.monsters.map(buildMonsterView),
    dice: [...game.dice],
    diceCount: diceCount(game, actingSeat, options.pack),
    rollsUsed: game.rollsUsed,
    throwsPerTurn: throwsPerTurn(game, actingSeat, options.pack),
    prompt,
    shop: [...game.shop],
    shopCosts: game.shop.map((cardId) =>
      cardId === null ? null : effectiveCardCost(game, actingSeat, cardId, options.pack),
    ),
    deckCount: game.deck.length,
    discard: [...game.discard],
  };
}

function buildMonsterView(monster: GameState["monsters"][number]): MonsterView {
  return {
    seat: monster.seat,
    monsterId: monster.monsterId,
    life: monster.life,
    maxLife: monster.maxLife,
    vp: monster.vp,
    energy: monster.energy,
    place: monster.place,
    keeps: [...monster.keeps],
    eliminated: monster.eliminated,
  };
}

function buildYouView(room: Room, game: GameState | null, viewerSeat: number): Snapshot["you"] {
  return {
    seat: viewerSeat,
    isHost: room.hostSeat === viewerSeat,
    isYourTurn: game !== null && game.turn.seat === viewerSeat,
    canAnswerPrompt: game !== null && game.prompt !== null && game.prompt.seat === viewerSeat,
  };
}
