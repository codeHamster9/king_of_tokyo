import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";

interface RunningServer {
  readonly process: ChildProcess;
  readonly stop: () => Promise<void>;
}

const ROOT = process.cwd();

async function waitForHealth(url: string, timeoutMs: number): Promise<void> {
  const started = Date.now();
  for (;;) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // The server is still starting.
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error(`timed out waiting for ${url}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** Runs the client build once for both servers. */
async function build(): Promise<void> {
  const child = spawn("pnpm", ["build"], { cwd: ROOT, stdio: "inherit" });
  const [code, signal] = (await once(child, "exit")) as [number | null, NodeJS.Signals | null];
  if (code !== 0) {
    throw new Error(`pnpm build failed with ${code ?? signal ?? "an unknown status"}`);
  }
}

/** Fails fast instead of silently reusing a server with another seed. */
async function assertPortFree(port: number): Promise<void> {
  try {
    await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) });
  } catch {
    return;
  }
  throw new Error(`port ${port} is already serving; free it before running the e2e gate`);
}

async function startServer(port: number, seed: string): Promise<RunningServer> {
  const child = spawn(process.execPath, ["packages/server/dist/main.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      RNG_SEED: seed,
      COOKIE_SECURE: "false",
    },
    // Fastify logs every request; keep the gate output readable.
    stdio: ["ignore", "ignore", "inherit"],
  });
  const exited = once(child, "exit").then(() => undefined);

  const stop = async (): Promise<void> => {
    if (child.exitCode !== null) {
      return;
    }
    child.kill("SIGTERM");
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5_000))]);
    if (child.exitCode === null) {
      child.kill("SIGKILL");
      await exited;
    }
  };

  try {
    await waitForHealth(`http://127.0.0.1:${port}/health`, 60_000);
  } catch (error) {
    await stop();
    throw error;
  }
  return { process: child, stop };
}

/**
 * Owns both e2e servers so Playwright never probes a closed port. Port 3000
 * keeps seed 967 for the v2.0 Bay and two-player regressions; port 3001 uses
 * seed 1803141 for the v2.1 six-player trigger/reaction gate. Both serve the
 * same build.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  await assertPortFree(3000);
  await assertPortFree(3001);
  await build();
  const primary = await startServer(3000, "967");
  let secondary: RunningServer;
  try {
    secondary = await startServer(3001, "1803141");
  } catch (error) {
    await primary.stop();
    throw error;
  }

  return async () => {
    await Promise.all([primary.stop(), secondary.stop()]);
  };
}
