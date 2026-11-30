import type { CloseReason, Command, ErrorMessage, Snapshot } from "@kot/protocol";

/** A Command minus `expectedVersion`, which the store stamps on send. */
type WithoutVersion<T> = T extends { readonly expectedVersion: number }
  ? Omit<T, "expectedVersion">
  : never;

export type CommandBody = WithoutVersion<Command>;

export type ConnectionState = "connecting" | "open" | "closed";

/**
 * The three fields from `docs/state.md` plus `closeReason`: the handshake
 * rejection is the only edge state the Snapshot cannot carry (the socket never
 * opened), so the store remembers why it stopped reconnecting.
 */
export interface StoreState {
  readonly snapshot: Snapshot | null;
  readonly pending: boolean;
  readonly connection: ConnectionState;
  readonly closeReason: CloseReason | null;
}

export interface SocketHandlers {
  onOpen(): void;
  onSnapshot(snapshot: Snapshot): void;
  onError(message: ErrorMessage): void;
  onClose(code: number, reason: string): void;
}

export interface RoomConnection {
  send(data: string): void;
  close(): void;
}

export type Connector = (code: string, handlers: SocketHandlers) => RoomConnection;

export interface RoomStore {
  getState(): StoreState;
  subscribe(listener: () => void): () => void;
  /** Opens the Room socket. Reconnecting to the same code is a no-op. */
  connect(code: string): void;
  /** Closes the socket and drops the Snapshot (the landing page). */
  disconnect(): void;
  send(command: CommandBody): boolean;
}

const INITIAL: StoreState = {
  snapshot: null,
  pending: false,
  connection: "connecting",
  closeReason: null,
};

const FATAL_CLOSES: Record<number, CloseReason> = {
  4403: "token_revoked",
  4404: "unknown_room",
  4409: "room_full",
  4410: "game_in_progress",
};

/**
 * One external store per tab. A message replaces the Snapshot wholesale when
 * its version is greater; a duplicate or out-of-order message is ignored. The
 * store never applies a Command and never merges snapshots.
 */
export function createRoomStore(connector: Connector): RoomStore {
  let state = INITIAL;
  const listeners = new Set<() => void>();
  let activeCode: string | null = null;
  let connection: RoomConnection | null = null;

  const emit = (): void => {
    for (const listener of listeners) {
      listener();
    }
  };

  const patch = (next: Partial<StoreState>): void => {
    state = { ...state, ...next };
    emit();
  };

  const accept = (incoming: Snapshot): void => {
    const current = state.snapshot;
    if (current === null || incoming.version > current.version) {
      patch({ snapshot: incoming });
    }
  };

  const handlers: SocketHandlers = {
    onOpen: () => patch({ connection: "open" }),
    onSnapshot: (incoming) => {
      accept(incoming);
      patch({ pending: false });
    },
    onError: (message) => {
      if (message.snapshot !== undefined) {
        accept(message.snapshot);
      }
      patch({ pending: false });
    },
    onClose: (code) => {
      const closeReason = FATAL_CLOSES[code] ?? null;
      patch({ connection: "closed", pending: false, closeReason });
    },
  };

  const closeConnection = (): void => {
    connection?.close();
    connection = null;
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect: (code) => {
      const normalized = code.toUpperCase();
      if (activeCode === normalized && connection !== null) {
        return;
      }
      closeConnection();
      activeCode = normalized;
      state = { ...INITIAL };
      emit();
      connection = connector(normalized, handlers);
    },
    disconnect: () => {
      closeConnection();
      activeCode = null;
      state = { ...INITIAL };
      emit();
    },
    send: (command) => {
      if (state.snapshot === null || state.pending || state.connection !== "open") {
        return false;
      }
      if (connection === null) {
        return false;
      }
      connection.send(
        JSON.stringify({ ...command, expectedVersion: state.snapshot.version } satisfies Command),
      );
      patch({ pending: true });
      return true;
    },
  };
}
