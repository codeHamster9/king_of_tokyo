import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

/**
 * The release gate from `docs/testing.md`: two real browsers play one seeded
 * Game from Room creation to the crown, then rematch. The server is started by
 * Playwright with `RNG_SEED=967`, so the dice sequence and Shop order below are
 * fixed; the test never sleeps, it waits for a rendered state.
 *
 * Seed 967 crowns by elimination rather than a fixed turn count; `playToCrown`
 * loops until the result screen, so scoring changes cannot pin the test to one
 * particular winner.
 */
const BASE_URL = "http://127.0.0.1:3000";
const RESULT_TIMEOUT = 20_000;

interface Player {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly frames: string[];
}

type ActionKind = "stay" | "roll" | "keepAndReroll" | "commit" | "buy" | "none";

interface Dice {
  readonly label: string;
  readonly face: string;
  readonly pressed: boolean;
}

interface FlowStats {
  yieldDecisions: number;
  rerolls: number;
  purchases: number;
}

async function newPlayer(browser: Browser): Promise<Player> {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  const frames: string[] = [];
  page.on("websocket", (socket) => {
    socket.on("framereceived", (event) => {
      frames.push(typeof event.payload === "string" ? event.payload : event.payload.toString());
    });
  });
  return { context, page, frames };
}

function roomCodeFromUrl(url: string): string {
  const match = /\/r\/([0-9A-Z]{6})\//.exec(new URL(url).pathname);
  if (match?.[1] === undefined) {
    throw new Error(`could not read a Room code from ${url}`);
  }
  return match[1];
}

async function createRoom(player: Player): Promise<string> {
  await player.page.goto("/");
  await expect(player.page.getByRole("heading", { name: "King of Tokyo" })).toBeVisible();
  await player.page.getByRole("button", { name: "Create Room" }).click();
  await expect(player.page).toHaveURL(/\/r\/[0-9A-Z]{6}\/lobby$/);
  return roomCodeFromUrl(player.page.url());
}

async function joinRoom(player: Player, code: string): Promise<void> {
  await player.page.goto(`/r/${code}`);
  await expect(player.page).toHaveURL(new RegExp(`/r/${code}/lobby$`));
}

async function claim(player: Player, monster: string): Promise<void> {
  const picker = player.page.getByRole("combobox", { name: "Monster" });
  await expect(picker).toBeVisible();
  await picker.selectOption({ label: monster });
  await player.page.getByRole("button", { name: "Claim", exact: true }).click();
  // Claim replaces the picker with Release/Ready, which is the settled state.
  await expect(player.page.getByRole("button", { name: "Release", exact: true })).toBeVisible();
}

async function ready(player: Player): Promise<void> {
  const button = player.page.getByRole("button", { name: "Ready", exact: true });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(player.page.getByRole("button", { name: "Unready", exact: true })).toBeVisible();
}

function isOnResult(page: Page): boolean {
  return new URL(page.url()).pathname.endsWith("/result");
}

async function readDice(page: Page): Promise<Dice[]> {
  const buttons = page.getByRole("button", { name: /^Die \d+: / });
  const count = await buttons.count();
  const dice: Dice[] = [];
  for (let index = 0; index < count; index += 1) {
    const die = buttons.nth(index);
    const label = (await die.getAttribute("aria-label")) ?? "";
    dice.push({
      label,
      face: label.slice(label.indexOf(": ") + 2),
      pressed: (await die.getAttribute("aria-pressed")) === "true",
    });
  }
  return dice;
}

async function detectAction(player: Player): Promise<ActionKind> {
  const { page } = player;
  if (await page.getByRole("dialog", { name: "Yield Tokyo?" }).isVisible()) {
    return "stay";
  }

  const roll = page.getByRole("button", { name: "Roll", exact: true });
  if ((await roll.isVisible()) && (await roll.isEnabled())) {
    return "roll";
  }

  const dice = await readDice(page);
  const commit = page.getByRole("button", { name: "Commit", exact: true });
  if (dice.length > 0 && (await commit.isVisible()) && (await commit.isEnabled())) {
    const reroll = page.getByRole("button", { name: "Reroll", exact: true });
    const canReroll = (await reroll.isVisible()) && (await reroll.isEnabled());
    const allSmash = dice.every((die) => die.face === "Smash");
    return canReroll && !allSmash ? "keepAndReroll" : "commit";
  }

  const endTurn = page.getByRole("button", { name: "End Turn", exact: true });
  if ((await endTurn.isVisible()) && (await endTurn.isEnabled())) {
    return "buy";
  }
  return "none";
}

/**
 * Polls both tables until one has a legal action or the crown redirects a page
 * to `/result`. This is the only waiting mechanism in the flow.
 */
async function waitForAction(players: readonly Player[]): Promise<Player | null> {
  const found: { player: Player | null; result: boolean } = { player: null, result: false };
  await expect
    .poll(
      async () => {
        if (players.some((player) => isOnResult(player.page))) {
          found.result = true;
          return "result";
        }
        for (const player of players) {
          if ((await detectAction(player)) !== "none") {
            found.player = player;
            return "action";
          }
        }
        return "none";
      },
      { message: "waiting for an enabled table action", timeout: RESULT_TIMEOUT },
    )
    .not.toBe("none");

  if (found.result) {
    return null;
  }
  if (found.player === null) {
    throw new Error("an action was detected but no player owned it");
  }
  return found.player;
}

async function readThrowCount(page: Page): Promise<number> {
  const text = await page.getByText(/^throw \d+ of \d+$/).textContent();
  const match = text === null ? null : /^throw (\d+) of \d+$/.exec(text);
  if (match?.[1] === undefined) {
    throw new Error(`could not read the throw counter from "${text ?? "nothing"}"`);
  }
  return Number(match[1]);
}

async function keepSmashes(page: Page): Promise<void> {
  const dice = await readDice(page);
  for (const die of dice) {
    if (die.face === "Smash" && !die.pressed) {
      await page.getByRole("button", { name: die.label, exact: true }).click();
    }
  }
  const smashes = dice.filter((die) => die.face === "Smash").length;
  await expect(page.getByRole("button", { name: /^Die \d+: /, pressed: true })).toHaveCount(
    smashes,
  );
}

async function waitForCommitOutcome(actor: Player, other: Player): Promise<void> {
  await expect
    .poll(
      async () => {
        if (isOnResult(actor.page) || isOnResult(other.page)) {
          return "result";
        }
        for (const player of [actor, other]) {
          if (await player.page.getByRole("dialog", { name: "Yield Tokyo?" }).isVisible()) {
            return "yield";
          }
        }
        if (await actor.page.getByRole("button", { name: "End Turn", exact: true }).isVisible()) {
          return "buying";
        }
        return "pending";
      },
      {
        message: "waiting for Commit to open a Yield prompt or the buy step",
        timeout: RESULT_TIMEOUT,
      },
    )
    .not.toBe("pending");
}

async function waitForNextTurnOrCrown(actor: Player, other: Player): Promise<void> {
  await expect
    .poll(
      async () => {
        if (isOnResult(actor.page) || isOnResult(other.page)) {
          return "result";
        }
        for (const player of [actor, other]) {
          if (await player.page.getByRole("button", { name: "Roll", exact: true }).isVisible()) {
            return "next";
          }
        }
        return "pending";
      },
      { message: "waiting for the next turn or the crown", timeout: RESULT_TIMEOUT },
    )
    .not.toBe("pending");
}

async function readDeckText(page: Page): Promise<string | null> {
  const deck = page.getByText(/^Deck: \d+$/);
  if (!(await deck.isVisible())) {
    return null;
  }
  return deck.textContent();
}

async function takeBuyingStep(actor: Player, other: Player): Promise<boolean> {
  const { page } = actor;
  let purchased = false;
  for (let slot = 1; slot <= 3; slot += 1) {
    const buy = page.getByRole("button", { name: `Buy slot ${slot}`, exact: true });
    if ((await buy.isVisible()) && (await buy.isEnabled())) {
      const before = await readDeckText(page);
      if (before === null) {
        throw new Error("the Shop deck counter was not readable");
      }
      await buy.click();
      // A purchase refills the slot from the deck, so the count must drop. A
      // purchase that eliminates the last rival crowns instead, which is legal.
      await expect
        .poll(
          async () => {
            if (isOnResult(actor.page) || isOnResult(other.page)) {
              return "result";
            }
            const now = await readDeckText(page);
            return now !== null && now !== before ? "bought" : "pending";
          },
          { message: "waiting for the purchase to apply", timeout: RESULT_TIMEOUT },
        )
        .not.toBe("pending");
      purchased = true;
      break;
    }
  }

  const endTurn = page.getByRole("button", { name: "End Turn", exact: true });
  if (await endTurn.isVisible()) {
    await expect(endTurn).toBeEnabled();
    await endTurn.click();
  }
  await waitForNextTurnOrCrown(actor, other);
  return purchased;
}

async function performAction(actor: Player, other: Player, stats: FlowStats): Promise<void> {
  const action = await detectAction(actor);
  switch (action) {
    case "stay": {
      await actor.page.getByRole("button", { name: "Stay", exact: true }).click();
      await expect(actor.page.getByRole("dialog", { name: "Yield Tokyo?" })).toBeHidden();
      stats.yieldDecisions += 1;
      return;
    }
    case "roll": {
      await actor.page.getByRole("button", { name: "Roll", exact: true }).click();
      await expect(actor.page.getByRole("button", { name: /^Die 1: / })).toBeVisible();
      await expect(
        actor.page.getByRole("button", { name: /^Die \d+: /, pressed: true }),
      ).toHaveCount(0);
      return;
    }
    case "keepAndReroll": {
      await keepSmashes(actor.page);
      const nextThrow = (await readThrowCount(actor.page)) + 1;
      await actor.page.getByRole("button", { name: "Reroll", exact: true }).click();
      await expect(actor.page.getByText(new RegExp(`^throw ${nextThrow} of \\d+$`))).toBeVisible();
      await expect(
        actor.page.getByRole("button", { name: /^Die \d+: /, pressed: true }),
      ).toHaveCount(0);
      stats.rerolls += 1;
      return;
    }
    case "commit": {
      await actor.page.getByRole("button", { name: "Commit", exact: true }).click();
      await waitForCommitOutcome(actor, other);
      return;
    }
    case "buy": {
      if (await takeBuyingStep(actor, other)) {
        stats.purchases += 1;
      }
      return;
    }
    case "none": {
      throw new Error("performAction called without an enabled action");
    }
  }
}

/**
 * The fixed strategy: keep every Smash and reroll the rest, always Stay in
 * Tokyo, buy the first affordable Shop slot, then end the Turn. It mirrors the
 * engine scenario used to choose the seed, so the Game finishes on turn 3.
 */
async function playToCrown(host: Player, guest: Player): Promise<FlowStats> {
  const players = [host, guest];
  const stats: FlowStats = { yieldDecisions: 0, rerolls: 0, purchases: 0 };
  for (let step = 0; step < 100; step += 1) {
    const actor = await waitForAction(players);
    if (actor === null) {
      return stats;
    }
    await performAction(actor, actor === host ? guest : host, stats);
  }
  throw new Error("the seeded Game did not reach a result within 100 actions");
}

function assertRedacted(frames: readonly string[], tokens: readonly string[]): void {
  expect(frames.length).toBeGreaterThan(0);
  for (const frame of frames) {
    expect(frame).not.toContain('"deck":');
    for (const token of tokens) {
      expect(frame).not.toContain(token);
    }

    const parsed = JSON.parse(frame) as { type?: unknown; snapshot?: { game?: unknown } };
    if (parsed.type !== "snapshot" || parsed.snapshot === undefined) {
      continue;
    }
    const game = parsed.snapshot.game as Record<string, unknown> | null | undefined;
    if (game === null || game === undefined) {
      continue;
    }
    expect(Object.hasOwn(game, "deck")).toBe(false);
    expect(typeof game.deckCount).toBe("number");
    expect(typeof game.diceCount).toBe("number");
    expect(typeof game.throwsPerTurn).toBe("number");
    expect(game.shopCosts).toHaveLength(3);
  }
}

test("two browsers play a seeded Game to the crown, then rematch with claims kept", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  try {
    const code = await createRoom(host);
    await joinRoom(guest, code);
    await claim(host, "Alienoid");
    await claim(guest, "Kraken");
    await ready(host);
    await ready(guest);

    const start = host.page.getByRole("button", { name: "Start Game" });
    await expect(start).toBeEnabled();
    await start.click();
    await expect(host.page).toHaveURL(new RegExp(`/r/${code}/table$`));
    await expect(guest.page).toHaveURL(new RegExp(`/r/${code}/table$`));

    const stats = await playToCrown(host, guest);
    expect(stats.rerolls).toBeGreaterThanOrEqual(1);
    expect(stats.yieldDecisions).toBeGreaterThanOrEqual(1);
    expect(stats.purchases).toBeGreaterThanOrEqual(1);

    // The crown is a Room Snapshot, so both tables follow it to /result.
    await expect(host.page).toHaveURL(new RegExp(`/r/${code}/result$`));
    await expect(guest.page).toHaveURL(new RegExp(`/r/${code}/result$`));
    for (const player of [host, guest]) {
      const winnerHeading = player.page.getByRole("heading", {
        name: /^(Alienoid|Kraken) wins$/,
      });
      await expect(winnerHeading).toBeVisible();
      const winner = (await winnerHeading.textContent())?.replace(" wins", "") ?? "";
      const standings = player.page.getByRole("table", { name: "Standings" });
      await expect(standings).toBeVisible();
      await expect(standings.getByRole("row")).toHaveCount(3);
      // Standings are in finishing order: Place 1 is the winner, not Seat 1.
      const firstPlace = standings.locator("tbody tr").first();
      await expect(firstPlace.locator("td").first()).toHaveText("1");
      await expect(firstPlace).toContainText(winner);
    }

    // Back to lobby is a link; the Room has been in the lobby since the crown.
    for (const player of [host, guest]) {
      await player.page.getByRole("link", { name: "Back to lobby" }).click();
      await expect(player.page).toHaveURL(new RegExp(`/r/${code}/lobby$`));
    }

    // Claims survive the crown; no claim step is needed for the rematch.
    await expect(host.page.getByRole("article", { name: "Seat 1: Alienoid" })).toBeVisible();
    await expect(host.page.getByRole("article", { name: "Seat 2: Kraken" })).toBeVisible();
    await ready(host);
    await ready(guest);
    await expect(start).toBeEnabled();
    await start.click();
    await expect(host.page).toHaveURL(new RegExp(`/r/${code}/table$`));
    await expect(guest.page).toHaveURL(new RegExp(`/r/${code}/table$`));
    for (const player of [host, guest]) {
      await expect(player.page.getByRole("article", { name: "Alienoid board" })).toBeVisible();
      await expect(player.page.getByRole("article", { name: "Kraken board" })).toBeVisible();
    }

    // The browser never receives the deck order or a Room token.
    const hostCookies = await host.context.cookies();
    const guestCookies = await guest.context.cookies();
    const tokens = [...hostCookies, ...guestCookies]
      .filter((cookie) => cookie.name === "kot_room")
      .map((cookie) => cookie.value);
    expect(tokens.length).toBeGreaterThanOrEqual(2);
    assertRedacted(host.frames, tokens);
    assertRedacted(guest.frames, tokens);
    expect(
      host.frames.some((frame) => (JSON.parse(frame) as { type?: unknown }).type === "snapshot"),
    ).toBe(true);
  } finally {
    await host.context.close();
    await guest.context.close();
  }
});

test("a hard refresh of /r/:code/table serves the SPA, not a 404", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Create Room" }).click();
    await expect(page).toHaveURL(/\/r\/[0-9A-Z]{6}\/lobby$/);
    const code = roomCodeFromUrl(page.url());

    const response = await page.goto(`/r/${code}/table`);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["content-type"]).toContain("text/html");

    // A lobby with no lastResult makes /table an illegal path: the SPA
    // redirects to the lobby instead of showing a raw 404.
    await expect(page).toHaveURL(new RegExp(`/r/${code}/lobby$`));
    await expect(page.getByRole("button", { name: "Start Game" })).toBeVisible();
  } finally {
    await context.close();
  }
});
