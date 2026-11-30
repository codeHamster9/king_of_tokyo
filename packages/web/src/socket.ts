import { serverMessageSchema } from "@kot/protocol";
import type { Connector, RoomConnection, SocketHandlers } from "./store";

const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 8_000;
const FATAL_CODES = new Set([4403, 4404, 4409, 4410]);

/**
 * The real transport at `/r/:code/ws`. A normal close reconnects with
 * exponential backoff; a handshake rejection (unknown Room, full, playing,
 * revoked token) is final. Every reconnect gets a full Snapshot from the
 * server, which the store replaces wholesale.
 */
export const connectRoomSocket: Connector = (
  code: string,
  handlers: SocketHandlers,
): RoomConnection => {
  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let attempts = 0;
  let closedByUs = false;

  const open = (): void => {
    const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${scheme}//${window.location.host}/r/${encodeURIComponent(code)}/ws`;
    const next = new WebSocket(url);
    socket = next;

    next.addEventListener("open", () => {
      attempts = 0;
      handlers.onOpen();
    });

    next.addEventListener("message", (event) => {
      if (typeof event.data !== "string") {
        return;
      }
      let data: unknown;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      const parsed = serverMessageSchema.safeParse(data);
      if (!parsed.success) {
        return;
      }
      if (parsed.data.type === "snapshot") {
        handlers.onSnapshot(parsed.data.snapshot);
      } else {
        handlers.onError(parsed.data);
      }
    });

    next.addEventListener("close", (event) => {
      if (closedByUs) {
        return;
      }
      handlers.onClose(event.code, event.reason);
      if (FATAL_CODES.has(event.code)) {
        return;
      }
      const delay = Math.min(RETRY_BASE_MS * 2 ** attempts, RETRY_MAX_MS);
      attempts += 1;
      retryTimer = setTimeout(open, delay);
    });
  };

  open();

  return {
    send: (data) => {
      socket?.send(data);
    },
    close: () => {
      closedByUs = true;
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      socket?.close();
      socket = null;
    },
  };
};
