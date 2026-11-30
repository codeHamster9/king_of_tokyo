import type { GameState } from "@kot/engine";
import type { GameView, MonsterView, ResultView, RoomView, Snapshot } from "@kot/protocol";
import type { Room } from "./rooms.js";
import { seatIsConnected } from "./rooms.js";

export interface SnapshotOptions {
  contentPack: string;
  yieldSeconds: number;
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
          deadline:
            room.promptDeadline ?? new Date(now + options.yieldSeconds * 1000).toISOString(),
        };

  return {
    phase: game.phase,
    firstSeat: game.firstSeat,
    turn: { seat: game.turn.seat, number: game.turn.number },
    monsters: game.monsters.map(buildMonsterView),
    dice: [...game.dice],
    rollsUsed: game.rollsUsed,
    prompt,
    shop: [...game.shop],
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
