import type { IncomingMessage } from "node:http";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { ROOM_COOKIE, serializeRoomCookie } from "./cookie.js";
import { closeSocket, type JoinResult, type RoomHub } from "./hub.js";

export interface WsOptions {
  cookieSecure: boolean;
}

/**
 * One WebSocket per Operator at `/r/:code/ws`. Join is resolved in a
 * preValidation hook, before the upgrade, so a new Operator's token can be
 * written into the 101 response with `Set-Cookie`. Join failures still upgrade
 * and are then closed with an application close code, which is what the
 * browser's `close` event can actually read.
 */
export function registerWsRoutes(app: FastifyInstance, hub: RoomHub, options: WsOptions): void {
  const plans = new WeakMap<IncomingMessage, JoinResult>();
  const cookies = new WeakMap<IncomingMessage, string>();

  const onHeaders = (headers: string[], request: IncomingMessage): void => {
    const cookie = cookies.get(request);
    if (cookie !== undefined) {
      headers.push(`Set-Cookie: ${cookie}`);
      cookies.delete(request);
    }
  };
  app.websocketServer.on("headers", onHeaders);
  app.addHook("onClose", async () => {
    app.websocketServer.off("headers", onHeaders);
  });

  app.get<{ Params: { code: string } }>(
    "/r/:code/ws",
    {
      websocket: true,
      preValidation: (request, _reply, done) => {
        if (!request.ws) {
          // A plain GET to the socket path must not mint a Seat or a token.
          done();
          return;
        }
        const result = hub.join(request.params.code, readToken(request));
        plans.set(request.raw, result);
        if (result.ok && result.plan.minted) {
          cookies.set(
            request.raw,
            serializeRoomCookie(result.plan.token, result.plan.room.code, {
              secure: options.cookieSecure,
            }),
          );
        }
        done();
      },
    },
    (socket, request) => {
      const result = plans.get(request.raw);
      plans.delete(request.raw);

      if (result === undefined) {
        closeSocket(socket, "unknown_room");
        return;
      }
      if (!result.ok) {
        closeSocket(socket, result.reason);
        return;
      }

      hub.attach(result.plan, socket);
      socket.on("message", (data) => {
        hub.handleFrame(socket, data.toString());
      });
      socket.on("close", () => hub.detach(socket));
      socket.on("error", () => hub.detach(socket));
    },
  );
}

function readToken(request: FastifyRequest): string | null {
  const cookies = request.cookies as Record<string, string | undefined> | undefined;
  const token = cookies?.[ROOM_COOKIE];
  return token === undefined || token.length === 0 ? null : token;
}
