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
    // Reported for information only: the scenario matrix is the gate, and no
    // coverage threshold may fail the build (docs/v2-plan.md lock 20).
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["packages/*/src/**/*.{ts,tsx}"],
    },
  },
});
