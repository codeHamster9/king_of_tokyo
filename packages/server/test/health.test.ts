import { describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";

describe("server skeleton", () => {
  it("answers /health", async () => {
    const app = await createServer();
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
