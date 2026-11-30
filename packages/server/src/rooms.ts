import type { GameResult, GameState } from "@kot/engine";

/** Every Room has exactly four Seats (ADR-0015). */
export const ROOM_SEATS = 4;

/**
 * The slice of a WebSocket the server needs. Keeping it structural lets the
 * hub run under a plain object in unit tests without pulling `ws` into every
 * module.
 */
export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

/** One Seat inside a Room. `token === null` means the Seat is empty. */
export interface SeatRecord {
  monsterId: string | null;
  ready: boolean;
  token: string | null;
  sockets: Set<SocketLike>;
}

/**
 * The single mutable record per Room (docs/state.md). The engine Game inside
 * is immutable; `applyCommand` swaps `game` and bumps `version`.
 */
export interface Room {
  readonly code: string;
  hostSeat: number;
  phase: "lobby" | "playing";
  gameNumber: number;
  seats: SeatRecord[];
  game: GameState | null;
  lastResult: GameResult | null;
  version: number;
  readonly createdAt: number;
  /** Server-only: last moment the Room had no connected sockets (IDA-21). */
  emptySince: number | null;
  /** Server-only: absolute Yield deadline for the live Prompt. */
  promptDeadline: string | null;
  /** Tokens revoked by kick; they cannot reconnect (ADR-0013). */
  readonly revokedTokens: Set<string>;
}

export function createEmptySeat(): SeatRecord {
  return { monsterId: null, ready: false, token: null, sockets: new Set() };
}

export function createRoom(code: string, token: string, now: number): Room {
  const seats = Array.from({ length: ROOM_SEATS }, createEmptySeat);
  const first = seats[0];
  if (first !== undefined) {
    first.token = token;
  }
  return {
    code,
    hostSeat: 0,
    phase: "lobby",
    gameNumber: 0,
    seats,
    game: null,
    lastResult: null,
    version: 0,
    createdAt: now,
    emptySince: now,
    promptDeadline: null,
    revokedTokens: new Set(),
  };
}

/**
 * Crockford base32 is case-insensitive and treats I/L as 1 and O as 0
 * (ADR-0015). Invite links may arrive in any case.
 */
export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[ILO]/g, (character) => (character === "O" ? "0" : "1"));
}

export function occupiedSeats(room: Room): number[] {
  const result: number[] = [];
  room.seats.forEach((seat, index) => {
    if (seat.token !== null) {
      result.push(index);
    }
  });
  return result;
}

export function seatOfToken(room: Room, token: string): number | null {
  const index = room.seats.findIndex((seat) => seat.token === token);
  return index < 0 ? null : index;
}

export function firstFreeSeat(room: Room): number | null {
  const index = room.seats.findIndex((seat) => seat.token === null);
  return index < 0 ? null : index;
}

export function seatIsConnected(seat: SeatRecord): boolean {
  return seat.sockets.size > 0;
}

export function roomIsConnected(room: Room): boolean {
  return room.seats.some(seatIsConnected);
}

/** Host passes clockwise to the next occupied Seat (ADR-0013, IDA-21 Abandon). */
export function passHostClockwise(room: Room): void {
  const current = room.hostSeat;
  for (let offset = 1; offset <= ROOM_SEATS; offset += 1) {
    const candidate = (current + offset) % ROOM_SEATS;
    if (room.seats[candidate]?.token != null) {
      room.hostSeat = candidate;
      return;
    }
  }
}

/** Frees a Seat and forgets its Monster claim and Ready flag. */
export function clearSeat(room: Room, seat: number): void {
  const record = room.seats[seat];
  if (record === undefined) {
    return;
  }
  record.monsterId = null;
  record.ready = false;
  record.token = null;
  record.sockets.clear();
}
