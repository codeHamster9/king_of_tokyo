import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "./server.js";

const rawPort = process.env.PORT ?? "3000";
const port = Number(rawPort);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`PORT must be an integer between 1 and 65535, got "${rawPort}"`);
}

const webIndex = fileURLToPath(new URL("../../web/dist/index.html", import.meta.url));

if (process.env.NODE_ENV === "production" && !existsSync(webIndex)) {
  throw new Error(`missing built client at ${webIndex}; run "pnpm build" before "pnpm start"`);
}

// Test-only reproducibility: one seed for every Room's RNG. Unset in production.
const rngSeed = parseSeed(process.env.RNG_SEED);

const app = await createServer(rngSeed === undefined ? {} : { rngSeed });
await app.listen({ port, host: "0.0.0.0" });

/** An integer is used directly; any other text is hashed by `createSeededRng`. */
function parseSeed(raw: string | undefined): number | string | undefined {
  if (raw === undefined || raw === "") {
    return undefined;
  }
  const numeric = Number(raw);
  return Number.isSafeInteger(numeric) ? numeric : raw;
}
