import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import { serializeRoomCookie } from "./cookie.js";
import type { RoomHub } from "./hub.js";

export interface HttpOptions {
  cookieSecure: boolean;
  /** `undefined` uses `packages/web/dist`; `null` disables static serving. */
  webRoot?: string | null | undefined;
}

const defaultWebRoot = fileURLToPath(new URL("../../web/dist/", import.meta.url));

/** Room creation is HTTP, never a Command (docs/protocol.md). */
export function registerHttpRoutes(app: FastifyInstance, hub: RoomHub, options: HttpOptions): void {
  app.post("/rooms", (_request, reply) => {
    const created = hub.createRoom();
    if (created === null) {
      return reply.code(503).send({ error: "room_capacity" });
    }
    reply.header(
      "set-cookie",
      serializeRoomCookie(created.token, created.room.code, { secure: options.cookieSecure }),
    );
    return reply.code(201).send({ code: created.room.code });
  });
}

/**
 * Serves the client and falls back to `index.html` for `/` and `/r/:code/*`, so
 * the SPA can render "Room not found" instead of a raw 404 (v1-screens.md).
 */
export async function registerSpa(app: FastifyInstance, webRoot?: string | null): Promise<void> {
  const root = webRoot === undefined ? defaultWebRoot : webRoot;

  if (root === null || !existsSync(root)) {
    app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "not_found" }));
    return;
  }

  await app.register(fastifyStatic, { root });
  app.setNotFoundHandler((request, reply) => {
    if (request.method === "GET" && (request.url === "/" || request.url.startsWith("/r/"))) {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ error: "not_found" });
  });
}
