import { randomBytes, randomInt } from "node:crypto";
import { BASE_V1 } from "@kot/content";
import type { ContentPack, Rng } from "@kot/engine";
import {
  type CloseReason,
  type Command,
  closeDetails,
  commandSchema,
  type ErrorCode,
  type Snapshot,
} from "@kot/protocol";
import { applyCommand } from "./commands.js";
import { createDeadlinePolicy, DEFAULT_YIELD_SECONDS, type RoomPolicy } from "./policy.js";
import {
  createRoom,
  firstFreeSeat,
  normalizeRoomCode,
  type Room,
  roomIsConnected,
  type SocketLike,
  seatOfToken,
} from "./rooms.js";
import { buildSnapshot } from "./snapshot.js";

export const DEFAULT_MAX_ROOMS = 200;
const CODE_ATTEMPTS = 8;
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export interface HubOptions {
  maxRooms?: number | undefined;
  yieldSeconds?: number | undefined;
  contentPack?: ContentPack | undefined;
  now?: (() => number) | undefined;
  tokenFactory?: (() => string) | undefined;
  codeFactory?: (() => string) | undefined;
  rngFactory?: (() => Rng) | undefined;
  policy?: RoomPolicy | undefined;
}

export interface JoinPlan {
  readonly room: Room;
  readonly seat: number;
  readonly token: string;
  readonly minted: boolean;
}

export type JoinResult =
  | { readonly ok: true; readonly plan: JoinPlan }
  | { readonly ok: false; readonly reason: CloseReason };

interface Connection {
  readonly room: Room;
  readonly seat: number;
  readonly token: string;
}

/**
 * Owns the Room map, tokens, sockets, and the synchronous apply path. This is
 * the server `rooms.ts + commands.ts + policy.ts` shell from docs/state.md.
 */
export class RoomHub {
  readonly rooms = new Map<string, Room>();
  private readonly options: HubOptions;
  private readonly policy: RoomPolicy;
  private readonly connections = new Map<SocketLike, Connection>();
  private readonly rngs = new WeakMap<Room, Rng>();
  private readonly pack: ContentPack;

  constructor(options: HubOptions = {}) {
    this.options = options;
    this.pack = options.contentPack ?? BASE_V1;
    this.policy =
      options.policy ??
      createDeadlinePolicy({ yieldSeconds: options.yieldSeconds ?? DEFAULT_YIELD_SECONDS });
  }

  get contentPack(): ContentPack {
    return this.pack;
  }

  now(): number {
    return this.options.now?.() ?? Date.now();
  }

  /** Creates a Room and reserves seat 0 for its Host. Null means capacity. */
  createRoom(): { room: Room; token: string } | null {
    if (this.rooms.size >= (this.options.maxRooms ?? DEFAULT_MAX_ROOMS)) {
      return null;
    }

    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
      const code = (this.options.codeFactory?.() ?? generateCode()).toUpperCase();
      if (this.rooms.has(code)) {
        continue;
      }
      const token = (this.options.tokenFactory ?? generateToken)();
      const room = createRoom(code, token, this.now());
      this.rooms.set(code, room);
      this.rngs.set(room, (this.options.rngFactory ?? defaultRngFactory)());
      return { room, token };
    }

    // A few collisions in a row are capacity, not an unbounded retry loop.
    return null;
  }

  getRoom(rawCode: string): Room | undefined {
    return this.rooms.get(normalizeRoomCode(rawCode));
  }

  /**
   * Resolves a WebSocket handshake. A new Operator gets a fresh Room-scoped
   * token and the first free Seat; an existing token reconnects to its Seat.
   * No version bump or broadcast happens here: `attach` does that once the
   * upgrade succeeds.
   */
  join(rawCode: string, token: string | null): JoinResult {
    const room = this.getRoom(rawCode);
    if (room === undefined) {
      return { ok: false, reason: "unknown_room" };
    }

    if (token !== null && room.revokedTokens.has(token)) {
      return { ok: false, reason: "token_revoked" };
    }

    if (token !== null) {
      const existing = seatOfToken(room, token);
      if (existing !== null) {
        return { ok: true, plan: { room, seat: existing, token, minted: false } };
      }
    }

    if (room.phase === "playing") {
      return { ok: false, reason: "game_in_progress" };
    }

    const seat = firstFreeSeat(room);
    if (seat === null) {
      return { ok: false, reason: "room_full" };
    }

    const mintedToken = (this.options.tokenFactory ?? generateToken)();
    const record = room.seats[seat];
    if (record === undefined) {
      return { ok: false, reason: "unknown_room" };
    }
    record.token = mintedToken;
    record.monsterId = null;
    record.ready = false;
    return { ok: true, plan: { room, seat, token: mintedToken, minted: true } };
  }

  /** Called after the upgrade succeeds. Attach is itself a versioned event. */
  attach(plan: JoinPlan, socket: SocketLike): void {
    const { room, seat, token } = plan;
    const record = room.seats[seat];
    if (record === undefined || record.token !== token) {
      closeSocket(socket, "unknown_room");
      return;
    }

    record.sockets.add(socket);
    this.connections.set(socket, { room, seat, token });
    room.emptySince = null;
    room.version += 1;
    const now = this.now();
    this.policy.attached?.(room, seat, now);
    this.policy.reconcile(room, now);
    this.broadcast(room, now);
  }

  /** A socket closed or was kicked. Connected is part of the Snapshot state. */
  detach(socket: SocketLike): void {
    const connection = this.connections.get(socket);
    if (connection === undefined) {
      return;
    }
    this.connections.delete(socket);

    const { room, seat, token } = connection;
    const record = room.seats[seat];
    if (record === undefined || record.token !== token) {
      // Kicked: the Seat was already freed and the token revoked.
      return;
    }
    if (!record.sockets.delete(socket)) {
      return;
    }

    const now = this.now();
    room.version += 1;
    this.policy.detached?.(room, seat, now);
    if (!roomIsConnected(room)) {
      room.emptySince = now;
      this.policy.emptied?.(room, now);
    }
    this.broadcast(room, now);
  }

  /** Handles one raw WebSocket frame on the synchronous write path. */
  handleFrame(socket: SocketLike, raw: string): void {
    const connection = this.connections.get(socket);
    if (connection === undefined) {
      return;
    }

    const parsed = parseFrame(raw);
    if (!parsed.ok) {
      sendError(socket, "unknown_command", parsed.message);
      return;
    }

    const now = this.now();
    const room = connection.room;
    const result = applyCommand(room, connection.seat, parsed.command, {
      contentPack: this.pack,
      rng: this.rngFor(room),
    });

    if (!result.ok) {
      if (result.code === "stale_version") {
        const snapshot = this.snapshotFor(room, connection.seat, now);
        sendError(socket, result.code, result.message, snapshot);
      } else {
        sendError(socket, result.code, result.message);
      }
      return;
    }

    this.policy.reconcile(room, now);
    this.broadcast(room, now);

    for (const kicked of result.kickedSockets) {
      this.connections.delete(kicked);
      closeSocket(kicked, "token_revoked");
    }
  }

  snapshotFor(room: Room, seat: number, now = this.now()): Snapshot {
    return buildSnapshot(room, seat, now, {
      contentPack: this.pack.id,
      yieldSeconds: this.options.yieldSeconds ?? DEFAULT_YIELD_SECONDS,
    });
  }

  /** One timestamp and one projection per Seat per broadcast. */
  broadcast(room: Room, now = this.now()): void {
    room.seats.forEach((record, seat) => {
      if (record.sockets.size === 0) {
        return;
      }
      const frame = JSON.stringify({
        type: "snapshot",
        snapshot: this.snapshotFor(room, seat, now),
      });
      for (const socket of record.sockets) {
        safeSend(socket, frame);
      }
    });
  }

  dispose(): void {
    for (const room of this.rooms.values()) {
      this.policy.dispose?.(room);
    }
    this.rooms.clear();
    this.connections.clear();
  }

  private rngFor(room: Room): Rng {
    let rng = this.rngs.get(room);
    if (rng === undefined) {
      rng = (this.options.rngFactory ?? defaultRngFactory)();
      this.rngs.set(room, rng);
    }
    return rng;
  }
}

function parseFrame(raw: string): { ok: true; command: Command } | { ok: false; message: string } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, message: "frame is not JSON" };
  }
  const parsed = commandSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, message: "frame is not a valid Command" };
  }
  return { ok: true, command: parsed.data };
}

function sendError(
  socket: SocketLike,
  code: ErrorCode,
  message: string,
  snapshot?: Snapshot,
): void {
  const frame =
    snapshot === undefined
      ? { type: "error", code, message }
      : { type: "error", code, message, snapshot };
  safeSend(socket, JSON.stringify(frame));
}

function safeSend(socket: SocketLike, frame: string): void {
  try {
    socket.send(frame);
  } catch {
    // The socket is closing; detach will reconcile the Seat.
  }
}

export function closeSocket(socket: SocketLike, reason: CloseReason): void {
  const details = closeDetails(reason);
  try {
    socket.close(details.code, details.reason);
  } catch {
    // Already closed.
  }
}

function generateCode(): string {
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += CROCKFORD[randomInt(CROCKFORD.length)];
  }
  return code;
}

function generateToken(): string {
  return randomBytes(24).toString("base64url");
}

function defaultRngFactory(): Rng {
  return { nextInt: (maxExclusive: number) => randomInt(maxExclusive) };
}
