import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import { BASE_V1 } from "@kot/content";
import { PROTOCOL_VERSION } from "@kot/protocol";
import Fastify, { type FastifyInstance } from "fastify";

const webDist = fileURLToPath(new URL("../../web/dist/", import.meta.url));

export async function createServer(): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });

  await app.register(cookie);
  await app.register(websocket);

  app.get("/health", async () => ({
    ok: true,
    service: "kot-server",
    contentPack: BASE_V1.id,
    protocolVersion: PROTOCOL_VERSION,
  }));

  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist });
    app.setNotFoundHandler((request, reply) => {
      if (request.method === "GET" && (request.url === "/" || request.url.startsWith("/r/"))) {
        return reply.sendFile("index.html");
      }
      return reply.code(404).send({ error: "not_found" });
    });
  }

  return app;
}
