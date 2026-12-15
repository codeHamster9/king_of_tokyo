import cookie from "@fastify/cookie";
import websocket from "@fastify/websocket";
import { BASE_V1 } from "@kot/content";
import { createSeededRng } from "@kot/engine";
import { PROTOCOL_VERSION } from "@kot/protocol";
import Fastify, { type FastifyInstance } from "fastify";
import { registerHttpRoutes, registerSpa } from "./http.js";
import { DEFAULT_MAX_ROOMS, type HubOptions, RoomHub } from "./hub.js";
import {
  DEFAULT_ABANDON_SECONDS,
  DEFAULT_EMPTY_ROOM_SECONDS,
  DEFAULT_YIELD_SECONDS,
} from "./policy.js";
import { registerWsRoutes } from "./ws.js";

export interface ServerOptions extends HubOptions {
  cookieSecure?: boolean;
  webRoot?: string | null;
  logger?: boolean;
  /**
   * Seeds every Room's RNG from one value. Tests use it to make dice and Shop
   * order reproducible; production leaves it unset and gets the crypto RNG.
   */
  rngSeed?: number | string;
}

export async function createServer(options: ServerOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? process.env.NODE_ENV !== "test",
  });

  const seed = options.rngSeed;
  const rngFactory =
    options.rngFactory ?? (seed === undefined ? undefined : () => createSeededRng(seed));

  const hub = new RoomHub({
    maxRooms: options.maxRooms ?? envInteger("MAX_ROOMS", DEFAULT_MAX_ROOMS),
    yieldSeconds: options.yieldSeconds ?? envInteger("YIELD_SECONDS", DEFAULT_YIELD_SECONDS),
    abandonSeconds:
      options.abandonSeconds ?? envInteger("ABANDON_SECONDS", DEFAULT_ABANDON_SECONDS),
    emptyRoomSeconds:
      options.emptyRoomSeconds ?? envInteger("EMPTY_ROOM_SECONDS", DEFAULT_EMPTY_ROOM_SECONDS),
    contentPack: options.contentPack ?? BASE_V1,
    now: options.now,
    timers: options.timers,
    tokenFactory: options.tokenFactory,
    codeFactory: options.codeFactory,
    rngFactory,
    policy: options.policy,
  });
  const cookieSecure = options.cookieSecure ?? envCookieSecure();

  await app.register(cookie);
  await app.register(websocket);

  app.get("/health", () => ({
    ok: true,
    service: "kot-server",
    contentPack: hub.contentPack.id,
    protocolVersion: PROTOCOL_VERSION,
  }));

  registerHttpRoutes(app, hub, { cookieSecure, webRoot: options.webRoot });
  registerWsRoutes(app, hub, { cookieSecure });
  await registerSpa(app, options.webRoot);

  app.addHook("onClose", async () => {
    hub.dispose();
  });

  return app;
}

function envInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer, got "${raw}"`);
  }
  return value;
}

function envCookieSecure(): boolean {
  const raw = process.env.COOKIE_SECURE;
  if (raw !== undefined) {
    return raw === "true";
  }
  return process.env.NODE_ENV === "production";
}
