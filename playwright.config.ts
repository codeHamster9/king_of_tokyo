import { defineConfig, devices } from "@playwright/test";

/**
 * The release gate runs against the built client served by `pnpm start`, not
 * the dev server: the SPA fallback and the cookie path are part of what ships.
 * `RNG_SEED` pins the Room RNG so dice and Shop order are identical every run;
 * `COOKIE_SECURE=false` lets the Room cookie travel over local HTTP.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "pnpm build && RNG_SEED=967 COOKIE_SECURE=false pnpm start",
    url: "http://127.0.0.1:3000/health",
    // Never reuse a server that might not carry this run's seed.
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
