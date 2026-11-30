import { fileURLToPath, URL } from "node:url";

const packageEntry = (name: string) =>
  fileURLToPath(new URL(`../packages/${name}/src/index.ts`, import.meta.url));

/**
 * Point workspace packages at their TypeScript sources so tests and the Vite
 * dev server never need a prior `pnpm build`.
 */
export const aliases = {
  engine: { "@kot/engine": packageEntry("engine") },
  content: { "@kot/content": packageEntry("content") },
  protocol: { "@kot/protocol": packageEntry("protocol") },
};
