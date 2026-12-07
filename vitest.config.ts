import { defineConfig } from "vitest/config";
import { aliases } from "./tools/aliases.ts";

export default defineConfig({
  resolve: {
    alias: {
      ...aliases.engine,
      ...aliases.content,
      ...aliases.protocol,
    },
  },
  test: {
    environment: "node",
    include: ["packages/**/test/**/*.test.{ts,tsx}"],
  },
});
