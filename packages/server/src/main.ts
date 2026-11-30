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

const app = await createServer();
await app.listen({ port, host: "0.0.0.0" });
