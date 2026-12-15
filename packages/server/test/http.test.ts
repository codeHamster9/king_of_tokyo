import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";

const webRoot = fileURLToPath(new URL("./fixtures/web/", import.meta.url));

function cookieValue(header: string | string[] | undefined, name: string): string | null {
  const value = Array.isArray(header) ? header.join("; ") : header;
  if (value === undefined) {
    return null;
  }
  const match = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(value);
  return match?.[1] ?? null;
}

describe("POST /rooms", () => {
  it("creates a Room, returns its code, and sets the Room-scoped token cookie", async () => {
    const app = await createServer({ logger: false, webRoot });
    const response = await app.inject({ method: "POST", url: "/rooms" });

    expect(response.statusCode).toBe(201);
    const body = response.json<{ code: string }>();
    expect(body.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{6}$/);

    const cookie = response.headers["set-cookie"];
    const token = cookieValue(cookie, "kot_room");
    expect(token).not.toBeNull();
    expect(String(cookie)).toContain(`Path=/r/${body.code}`);
    expect(String(cookie)).toContain("HttpOnly");
    expect(String(cookie)).toContain("SameSite=Lax");
    expect(String(cookie)).not.toContain("Secure");

    await app.close();
  });

  it("adds Secure to the cookie when configured", async () => {
    const app = await createServer({ logger: false, webRoot, cookieSecure: true });
    const response = await app.inject({ method: "POST", url: "/rooms" });

    expect(response.statusCode).toBe(201);
    expect(String(response.headers["set-cookie"])).toContain("Secure");

    await app.close();
  });
});

describe("Room capacity", () => {
  it("returns 503 room_capacity past MAX_ROOMS and creates nothing", async () => {
    const app = await createServer({ logger: false, webRoot, maxRooms: 1 });

    const first = await app.inject({ method: "POST", url: "/rooms" });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({ method: "POST", url: "/rooms" });
    expect(second.statusCode).toBe(503);
    expect(second.json()).toEqual({ error: "room_capacity" });
    expect(second.headers["set-cookie"]).toBeUndefined();
    expect(second.json()).not.toHaveProperty("code");

    await app.close();
  });

  it("reports 503 when generated codes keep colliding", async () => {
    const app = await createServer({
      logger: false,
      webRoot,
      maxRooms: 10,
      codeFactory: () => "AAAAAA",
    });

    expect((await app.inject({ method: "POST", url: "/rooms" })).statusCode).toBe(201);
    const collision = await app.inject({ method: "POST", url: "/rooms" });
    expect(collision.statusCode).toBe(503);
    expect(collision.json()).toEqual({ error: "room_capacity" });
    expect(collision.headers["set-cookie"]).toBeUndefined();

    await app.close();
  });
});

describe("SPA fallback", () => {
  it("serves index.html for the bare Room path and its screens", async () => {
    const app = await createServer({ logger: false, webRoot });

    for (const url of [
      "/",
      "/r/ABC123",
      "/r/abc123/lobby",
      "/r/ABC123/table",
      "/r/ABC123/result",
    ]) {
      const response = await app.inject({ method: "GET", url });
      expect(response.statusCode, url).toBe(200);
      expect(response.headers["content-type"]).toContain("text/html");
      expect(response.body).toContain("King of Tokyo test fixture");
    }

    await app.close();
  });

  it("keeps a real 404 for non-Room paths", async () => {
    const app = await createServer({ logger: false, webRoot });
    const response = await app.inject({ method: "GET", url: "/nope" });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "not_found" });

    await app.close();
  });

  it("serves health", async () => {
    const app = await createServer({ logger: false, webRoot });
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ok: true,
      service: "kot-server",
      contentPack: "base-v1",
      protocolVersion: 1,
    });

    await app.close();
  });
});
