import { defineConfig, devices } from "@playwright/test";

/**
 * The release gate runs against the built client served by `pnpm start`, not
 * the dev server: the SPA fallback and the cookie path are part of what ships.
 * `RNG_SEED` pins the Room RNG so dice and Shop order are identical every run;
 * `COOKIE_SECURE=false` lets the Room cookie travel over local HTTP.
 *
 * Two servers share one build. Port 3000 keeps seed 967 for the v2.0 Bay and
 * two-player regressions; `e2e/global-setup.ts` boots port 3001 with seed
 * 1803141 for the v2.1 six-player trigger/reaction gate after this build.
 */
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
