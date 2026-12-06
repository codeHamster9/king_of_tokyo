import type { AddressInfo } from "node:net";
import type { CommandV2 as Command, SnapshotV2 as Snapshot, v2 } from "@kot/protocol";
import type { FastifyInstance } from "fastify";
import { WebSocket } from "ws";
import { ROOM_COOKIE } from "../src/cookie.js";
import { createServer, type ServerOptions } from "../src/server.js";

export type ServerMessage = v2.ServerMessage;
export type ErrorMessage = v2.ErrorMessage;

export const webRoot = new URL("./fixtures/web/", import.meta.url).pathname;

export interface TestServer {
  app: FastifyInstance;
  port: number;
}

export async function startServer(options: ServerOptions = {}): Promise<TestServer> {
  const app = await createServer({ logger: false, webRoot, ...options });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  if (address === null || typeof address === "string") {
    throw new Error("test server did not bind a TCP port");
  }
  return { app, port: (address as AddressInfo).port };
}

export interface RoomSession {
  code: string;
  token: string;
}

export async function createRoom(app: FastifyInstance): Promise<RoomSession> {
  const response = await app.inject({ method: "POST", url: "/rooms" });
  if (response.statusCode !== 201) {
    throw new Error(`POST /rooms failed with ${response.statusCode}: ${response.body}`);
  }
  const { code } = response.json<{ code: string }>();
  const token = tokenFromSetCookie(response.headers["set-cookie"]);
  if (token === null) {
    throw new Error("POST /rooms did not set a token cookie");
  }
  return { code, token };
}

export function tokenFromSetCookie(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header.join("; ") : header;
  if (value === undefined) {
    return null;
  }
  const match = new RegExp(`(?:^|;\\s*)${ROOM_COOKIE}=([^;]+)`).exec(value);
  return match?.[1] === undefined ? null : decodeURIComponent(match[1]);
}

export function sessionCookie(token: string | null): string | null {
  return token === null ? null : `${ROOM_COOKIE}=${encodeURIComponent(token)}`;
}

interface Waiter {
  readonly resolve: (message: ServerMessage) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export interface TestClient {
  readonly ws: WebSocket;
  readonly raw: string[];
  readonly messages: ServerMessage[];
  readonly closed: Promise<{ code: number; reason: string }>;
  token: string | null;
  snapshot: Snapshot | null;
  nextMessage(timeoutMs?: number): Promise<ServerMessage>;
  nextSnapshot(timeoutMs?: number): Promise<Snapshot>;
  nextError(timeoutMs?: number): Promise<ErrorMessage>;
  waitForVersion(version: number, timeoutMs?: number): Promise<Snapshot>;
  send(command: Command): void;
  close(): void;
}

export async function connect(
  port: number,
  code: string,
  cookie: string | null = null,
): Promise<TestClient> {
  const url = `ws://127.0.0.1:${port}/r/${code}/ws`;
  const ws = new WebSocket(url, cookie === null ? {} : { headers: { cookie } });
  const messages: ServerMessage[] = [];
  const raw: string[] = [];
  const waiters: Waiter[] = [];
  let token: string | null = null;
  let snapshot: Snapshot | null = null;

  ws.on("upgrade", (response) => {
    token = tokenFromSetCookie(response.headers["set-cookie"]);
  });

  ws.on("message", (data) => {
    const text = data.toString();
    raw.push(text);
    const message = JSON.parse(text) as ServerMessage;
    if (message.type === "snapshot") {
      snapshot = message.snapshot;
    }
    const waiter = waiters.shift();
    if (waiter !== undefined) {
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    } else {
      messages.push(message);
    }
  });

  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    ws.on("close", (code, reason) => resolve({ code, reason: reason.toString() }));
  });

  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });

  function nextMessage(timeoutMs = 1000): Promise<ServerMessage> {
    const queued = messages.shift();
    if (queued !== undefined) {
      return Promise.resolve(queued);
    }
    return new Promise<ServerMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = waiters.findIndex((waiter) => waiter.timer === timer);
        if (index >= 0) {
          waiters.splice(index, 1);
        }
        reject(new Error(`timed out after ${timeoutMs} ms waiting for a message`));
      }, timeoutMs);
      waiters.push({ resolve, reject, timer });
    });
  }

  const client: TestClient = {
    ws,
    raw,
    messages,
    closed,
    get token() {
      return token;
    },
    get snapshot() {
      return snapshot;
    },
    nextMessage,
    async nextSnapshot(timeoutMs = 1000) {
      for (;;) {
        const message = await nextMessage(timeoutMs);
        if (message.type === "snapshot") {
          return message.snapshot;
        }
      }
    },
    async nextError(timeoutMs = 1000) {
      for (;;) {
        const message = await nextMessage(timeoutMs);
        if (message.type === "error") {
          return message;
        }
      }
    },
    async waitForVersion(version, timeoutMs = 1000) {
      while ((snapshot?.version ?? -1) < version) {
        await nextMessage(timeoutMs);
      }
      while (messages.length > 0) {
        await nextMessage(timeoutMs);
      }
      if (snapshot === null) {
        throw new Error("no Snapshot has arrived");
      }
      return snapshot;
    },
    send(command) {
      ws.send(JSON.stringify(command));
    },
    close() {
      ws.close();
    },
  };
  await client.nextSnapshot();
  return client;
}

export async function connectExpectingClose(
  port: number,
  code: string,
  cookie: string | null = null,
  timeoutMs = 2000,
): Promise<{ code: number; reason: string }> {
  const url = `ws://127.0.0.1:${port}/r/${code}/ws`;
  const ws = new WebSocket(url, cookie === null ? {} : { headers: { cookie } });
  ws.on("error", () => {});
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`timed out after ${timeoutMs} ms waiting for a close frame`));
    }, timeoutMs);
    ws.on("close", (closeCode, reason) => {
      clearTimeout(timer);
      resolve({ code: closeCode, reason: reason.toString() });
    });
  });
}

export async function expectSilence(client: TestClient, timeoutMs = 80): Promise<void> {
  await expectRejects(client.nextMessage(timeoutMs), /timed out/);
}

async function expectRejects(promise: Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error && pattern.test(error.message)) {
      return;
    }
    throw error;
  }
  throw new Error("expected no message, but one arrived");
}

export async function expectTimeout(promise: Promise<unknown>, timeoutMs: number): Promise<void> {
  const timer = new Promise((resolve) => setTimeout(resolve, timeoutMs));
  await Promise.race([promise, timer]);
}

/**
 * Sends a Command with the client's current version and drains one Snapshot
 * from every connected client. Returns the actor's new Snapshot.
 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type CommandBody = DistributiveOmit<Command, "expectedVersion">;

export async function act(
  actor: TestClient,
  others: readonly TestClient[],
  command: CommandBody,
): Promise<Snapshot> {
  const base = await actor.waitForVersion(actor.snapshot?.version ?? 0);
  for (const other of others) {
    await other.waitForVersion(other.snapshot?.version ?? 0);
  }

  const target = base.version + 1;
  actor.send({ ...command, expectedVersion: base.version } as Command);
  const next = await actor.waitForVersion(target);
  for (const other of others) {
    await other.waitForVersion(target);
  }
  return next;
}

export const MONSTER_IDS = [
  "alienoid",
  "cyber-bunny",
  "gigazaur",
  "kraken",
  "meka-dragon",
  "the-king",
] as const;

/** Claims a distinct Monster and readies every client, then the first starts. */
export async function startGame(
  host: TestClient,
  others: readonly TestClient[],
): Promise<Snapshot> {
  const all = [host, ...others];
  await host.waitForVersion(Math.max(...all.map((client) => client.snapshot?.version ?? 0)));
  for (const client of all) {
    await client.waitForVersion(host.snapshot?.version ?? 0);
  }

  await act(host, others, { type: "claimMonster", monsterId: MONSTER_IDS[0] });
  for (let index = 1; index < all.length; index += 1) {
    const client = all[index];
    const monsterId = MONSTER_IDS[index];
    if (client === undefined || monsterId === undefined) {
      throw new Error(`missing client or Monster id for Seat ${index}`);
    }
    const peers = all.filter((candidate) => candidate !== client);
    await act(client, peers, { type: "claimMonster", monsterId });
  }
  for (const client of all) {
    const peers = all.filter((candidate) => candidate !== client);
    await act(client, peers, { type: "setReady", ready: true });
  }
  const peers = all.filter((candidate) => candidate !== host);
  return act(host, peers, { type: "startGame" });
}

/** Settles seats 0 and 1, readies both, and starts the Game. */
export async function startTwoPlayerGame(host: TestClient, guest: TestClient): Promise<void> {
  await startGame(host, [guest]);
}

export function clientForTurn(
  snapshot: Snapshot | null,
  host: TestClient,
  guest: TestClient,
): TestClient {
  if (snapshot === null || snapshot.game === null) {
    throw new Error("no Game in Snapshot");
  }
  return snapshot.game.turn.seat === 0 ? host : guest;
}
