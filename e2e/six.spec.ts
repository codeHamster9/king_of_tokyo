import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

/**
 * The v2.1 release gate from `docs/v2-plan.md`: six real browsers play one
 * seeded Game on the dedicated port-3001 server (`RNG_SEED=1803141`) and reach
 * every v2.1 surface through the public UI — a public Smoke token, a Psychic
 * Probe reaction Decision, a Freeze Time extra turn, and an It Has a Child!
 * revival — without any test-only server hook.
 *
 * The strategy is the same deterministic policy used to choose the seed:
 * - Roll once per Turn and Commit immediately (no rerolls, so the dice stream
 *   is fixed by the seed).
 * - Buy the first unowned target card on offer, by priority: Smoke Cloud,
 *   Psychic Probe, Freeze Time, It Has a Child!; otherwise end the Turn. A
 *   target that is on offer but unaffordable blocks purchases for that Turn.
 * - Optional choices and Mimic offers pass; an extra-turn offer accepts.
 * - Yield Stay only for the Monster that owns It Has a Child!, so that Monster
 *   dies and revives; every other defender leaves Tokyo.
 *
 * With seed 1803141 the observed milestones are: Smoke Cloud bought on Turn 6
 * and its three Smoke counters public on every table; Psychic Probe bought on
 * Turn 8 and a reaction Choice opens on the next other Monster's Commit;
 * Freeze Time bought on Turn 27 and accepts its extra turn on Turn 33; It Has a
 * Child! bought on Turn 38 and revives its owner on Turn 45. The crown follows
 * on Turn 59, so the flow stops at the revival with the Game still live.
 *
 * The old v2.0 servers keep seed 967; this spec only ever talks to 3001.
 */
const SIX_URL = "http://127.0.0.1:3001";
const STEP_TIMEOUT = 20_000;
const ACTION_CAP = 900;
const MONSTERS = ["Alienoid", "Cyber Bunny", "Gigazaur", "Kraken", "Meka Dragon", "The King"];

interface Player {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly frames: string[];
  seat: number;
}

interface Target {
  readonly name: string;
  readonly key: string;
  /** Set when buying this card designates the revival owner. */
  readonly revival?: boolean;
}

const TARGETS: readonly Target[] = [
  { name: "Smoke Cloud", key: "card.smoke-cloud" },
  { name: "Psychic Probe", key: "card.psychic-probe" },
  { name: "Freeze Time", key: "card.freeze-time" },
  { name: "It Has a Child!", key: "card.it-has-a-child", revival: true },
];

interface Milestones {
  acquired: Set<string>;
  tokenSeen: boolean;
  reactionSeen: boolean;
  extraTurnSeen: boolean;
  extraTurnSeat: number | null;
  extraTurnTurn: number | null;
  extraTurnVerified: boolean;
  childSeat: number | null;
  childHeld: boolean;
  revived: boolean;
}

function freshMilestones(): Milestones {
  return {
    acquired: new Set<string>(),
    tokenSeen: false,
    reactionSeen: false,
    extraTurnSeen: false,
    extraTurnSeat: null,
    extraTurnTurn: null,
    extraTurnVerified: false,
    childSeat: null,
    childHeld: false,
    revived: false,
  };
}

async function newPlayer(browser: Browser): Promise<Player> {
  const context = await browser.newContext({ baseURL: SIX_URL });
  const page = await context.newPage();
  const frames: string[] = [];
  page.on("websocket", (socket) => {
    socket.on("framereceived", (event) => {
      frames.push(typeof event.payload === "string" ? event.payload : event.payload.toString());
    });
  });
  return { context, page, frames, seat: -1 };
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

async function readTurnNumber(page: Page): Promise<number> {
  const text = await page
    .getByText(/^Turn \d+$/)
    .first()
    .textContent();
  const match = text === null ? null : /^Turn (\d+)$/.exec(text);
  if (match?.[1] === undefined) {
    throw new Error(`could not read the Turn number from "${text ?? "nothing"}"`);
  }
  return Number(match[1]);
}

async function readDeckCount(page: Page): Promise<string | null> {
  const deck = page.getByText(/^Deck: \d+$/);
  if (!(await deck.isVisible())) {
    return null;
  }
  return deck.textContent();
}

async function findEnabled(players: readonly Player[], name: string): Promise<Player | null> {
  for (const player of players) {
    const button = player.page.getByRole("button", { name, exact: true });
    if ((await button.isVisible()) && (await button.isEnabled())) {
      return player;
    }
  }
  return null;
}

async function pendingDecisionPlayer(players: readonly Player[]): Promise<Player | null> {
  for (const player of players) {
    if (await player.page.getByTestId("decision-modal").isVisible()) {
      return player;
    }
  }
  return null;
}

interface WireDecision {
  readonly id: string;
  readonly seat: number;
}

interface WireSnapshot {
  readonly game?: { readonly decisions?: readonly WireDecision[] } | null;
  readonly you?: { readonly seat?: number };
}

/** The Decision ids the browser has for this Operator, from its last Snapshot. */
function ownDecisionIds(player: Player): string[] {
  for (let index = player.frames.length - 1; index >= 0; index -= 1) {
    const frame = player.frames[index];
    if (frame === undefined) {
      continue;
    }
    const parsed = JSON.parse(frame) as { type?: unknown; snapshot?: WireSnapshot };
    if (parsed.type !== "snapshot" || parsed.snapshot === undefined) {
      continue;
    }
    const seat = parsed.snapshot.you?.seat;
    return (parsed.snapshot.game?.decisions ?? [])
      .filter((decision) => decision.seat === seat)
      .map((decision) => decision.id)
      .sort();
  }
  return [];
}

/** Waits for the next rendered decision, buystep, turn, or crown. */
async function waitForNextState(players: readonly Player[]): Promise<void> {
  await expect
    .poll(
      async () => {
        if (players.some((player) => isOnResult(player.page))) {
          return "result";
        }
        if ((await pendingDecisionPlayer(players)) !== null) {
          return "decision";
        }
        if ((await findEnabled(players, "Roll")) !== null) {
          return "roll";
        }
        if ((await findEnabled(players, "End Turn")) !== null) {
          return "buying";
        }
        return "pending";
      },
      { message: "waiting for the next table state", timeout: STEP_TIMEOUT },
    )
    .not.toBe("pending");
}

/** Reads the board text for one Seat from any table. */
async function boardText(page: Page, seat: number): Promise<string> {
  const board = page.getByTestId(`board-${seat}`);
  await expect(board).toBeVisible();
  return (await board.textContent()) ?? "";
}

async function observeToken(players: readonly Player[], milestones: Milestones): Promise<void> {
  if (milestones.tokenSeen) {
    return;
  }
  for (const owner of players) {
    const tokens = owner.page.getByTestId(`tokens-${owner.seat}`);
    if ((await tokens.count()) === 0) {
      continue;
    }
    const text = (await tokens.first().textContent()) ?? "";
    if (!text.includes("Smoke")) {
      continue;
    }
    // The token must be public: a different Operator sees the same counters.
    const witness = players.find((player) => player.seat !== owner.seat);
    if (witness === undefined) {
      throw new Error("no second Operator to witness the public token");
    }
    await expect(witness.page.getByTestId(`tokens-${owner.seat}`)).toContainText("Smoke");
    expect(text).toContain("Smoke 3");
    milestones.tokenSeen = true;
    return;
  }
}

async function observeRevival(players: readonly Player[], milestones: Milestones): Promise<void> {
  const childSeat = milestones.childSeat;
  if (childSeat === null) {
    return;
  }
  const observer = players.find((player) => player.seat !== childSeat);
  if (observer === undefined) {
    throw new Error("no observer for the revival Seat");
  }
  const text = await boardText(observer.page, childSeat);
  if (text.includes("It Has a Child!")) {
    milestones.childHeld = true;
  }
  if (!milestones.childHeld || milestones.revived) {
    return;
  }
  if (text.includes("It Has a Child!") || text.includes("Eliminated")) {
    return;
  }
  const board = observer.page.getByTestId(`board-${childSeat}`);
  expect(await board.getAttribute("data-place")).toBe("outside");
  expect(text).toContain("Life 10/10");
  expect(text).toContain("Victory Points 0");
  expect(text).toContain("No Keep cards");
  milestones.revived = true;
}

function targetArticle(player: Player, target: Target) {
  return player.page
    .getByRole("article", { name: /^Shop slot \d+$/ })
    .filter({ has: player.page.getByRole("heading", { name: target.name, exact: true }) });
}

/**
 * Buys the first unowned target on offer. Returns false when the acting Seat
 * must end its Turn: no target is on offer, or the first offer is unaffordable.
 */
async function buyTarget(player: Player, milestones: Milestones): Promise<boolean> {
  for (const target of TARGETS) {
    if (milestones.acquired.has(target.key)) {
      continue;
    }
    const article = targetArticle(player, target);
    if ((await article.count()) === 0) {
      continue;
    }
    const buy = article.first().getByRole("button", { name: /^Buy slot \d+$/ });
    if (!(await buy.isEnabled())) {
      return false;
    }
    const before = await readDeckCount(player.page);
    await buy.click();
    await expect
      .poll(
        async () => {
          const now = await readDeckCount(player.page);
          return now !== null && now !== before ? "bought" : "pending";
        },
        { message: `waiting for ${target.name} to be purchased`, timeout: STEP_TIMEOUT },
      )
      .not.toBe("pending");
    milestones.acquired.add(target.key);
    if (target.revival === true) {
      milestones.childSeat = player.seat;
    }
    return true;
  }
  return false;
}

async function answerDecision(
  players: readonly Player[],
  decisionOwner: Player,
  milestones: Milestones,
): Promise<void> {
  const modal = decisionOwner.page.getByTestId("decision-modal");
  const kind = await modal.getAttribute("data-kind");
  const other = players.find((player) => player.seat !== decisionOwner.seat);
  if (other === undefined) {
    throw new Error("no second Operator to witness the Decision");
  }
  const before = ownDecisionIds(decisionOwner);

  if (kind === "yield") {
    // Only the revival owner stays; everyone else leaves Tokyo.
    const response = decisionOwner.seat === milestones.childSeat ? "Stay" : "Leave";
    await modal.getByRole("button", { name: response, exact: true }).click();
  } else if (kind === "extraTurn") {
    milestones.extraTurnSeen = true;
    milestones.extraTurnSeat = decisionOwner.seat;
    milestones.extraTurnTurn = await readTurnNumber(decisionOwner.page);
    await expect(
      other.page.locator('[data-testid="decision-banner"][data-kind="extraTurn"]'),
    ).toBeVisible();
    await modal.getByRole("button", { name: "Accept", exact: true }).click();
    // The queued grant is public table state.
    await expect(other.page.getByTestId(`extra-turn-${decisionOwner.seat}`)).toBeVisible();
  } else {
    // Psychic Probe and any other optional Choice default to Pass.
    if (kind === "choice") {
      milestones.reactionSeen = true;
      await expect(
        other.page.locator('[data-testid="decision-banner"][data-kind="choice"]').first(),
      ).toBeVisible();
    }
    await modal.getByRole("button", { name: "Pass", exact: true }).click();
  }

  // Answering one Decision can reveal the next owned Decision immediately.
  await expect
    .poll(
      async () => {
        if (!(await modal.isVisible())) {
          return "answered";
        }
        const now = ownDecisionIds(decisionOwner);
        return now.length === before.length && now.every((id, index) => id === before[index])
          ? "pending"
          : "answered";
      },
      { message: "waiting for the Decision to be applied", timeout: STEP_TIMEOUT },
    )
    .not.toBe("pending");
}

/**
 * Plays until a token, a reaction Choice, an extra turn, and a revival have
 * all been observed. Every wait is rendered state; the only script is the
 * fixed policy described at the top of the file.
 */
async function playToSurfaces(players: readonly Player[], milestones: Milestones): Promise<void> {
  for (let step = 0; step < ACTION_CAP; step += 1) {
    if (players.some((player) => isOnResult(player.page))) {
      break;
    }

    await observeToken(players, milestones);
    await observeRevival(players, milestones);
    if (
      milestones.tokenSeen &&
      milestones.reactionSeen &&
      milestones.extraTurnVerified &&
      milestones.revived
    ) {
      return;
    }

    const decisionOwner = await pendingDecisionPlayer(players);
    if (decisionOwner !== null) {
      await answerDecision(players, decisionOwner, milestones);
      continue;
    }

    const roller = await findEnabled(players, "Roll");
    if (roller !== null) {
      await roller.page.getByRole("button", { name: "Roll", exact: true }).click();
      await expect(roller.page.getByRole("button", { name: /^Die 1: / })).toBeVisible();
      continue;
    }

    const committer = await findEnabled(players, "Commit");
    if (committer !== null) {
      await committer.page.getByRole("button", { name: "Commit", exact: true }).click();
      await waitForNextState(players);
      continue;
    }

    const buyer = await findEnabled(players, "End Turn");
    if (buyer !== null) {
      if (await buyTarget(buyer, milestones)) {
        continue;
      }
      const turnBefore = await readTurnNumber(buyer.page);
      await buyer.page.getByRole("button", { name: "End Turn", exact: true }).click();
      await waitForNextState(players);

      // A queued extra turn re-opens the same Seat's Turn immediately.
      if (!milestones.extraTurnVerified && milestones.extraTurnSeat === buyer.seat) {
        await expect
          .poll(
            async () => {
              if (players.some((player) => isOnResult(player.page))) {
                return "result";
              }
              const roll = buyer.page.getByRole("button", { name: "Roll", exact: true });
              if (!(await roll.isVisible()) || !(await roll.isEnabled())) {
                return "pending";
              }
              return (await readTurnNumber(buyer.page)) > (milestones.extraTurnTurn ?? turnBefore)
                ? "extra"
                : "pending";
            },
            { message: "waiting for the queued extra turn", timeout: STEP_TIMEOUT },
          )
          .not.toBe("pending");
        milestones.extraTurnVerified = true;
      }
      continue;
    }

    await waitForNextState(players);
  }

  if (players.some((player) => isOnResult(player.page))) {
    throw new Error("the Game crowned before every v2.1 surface was observed");
  }
  throw new Error(
    `the six-player flow hit the ${ACTION_CAP}-action cap before every surface was observed`,
  );
}

function assertRedacted(player: Player, tokens: readonly string[]): void {
  expect(player.frames.length).toBeGreaterThan(0);
  for (const frame of player.frames) {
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
  }
}

test("six browsers reach a token, reaction, extra turn, and revival through the UI", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const players: Player[] = [];
  for (let index = 0; index < 6; index += 1) {
    players.push(await newPlayer(browser));
  }
  const [host, ...guests] = players;
  if (host === undefined) {
    throw new Error("the flow needs a host");
  }

  const milestones = freshMilestones();
  try {
    const code = await createRoom(host);
    for (const guest of guests) {
      await joinRoom(guest, code);
    }
    for (const [index, player] of players.entries()) {
      const monster = MONSTERS[index];
      if (monster === undefined) {
        throw new Error(`no Monster for player ${index}`);
      }
      await claim(player, monster);
    }
    for (const player of players) {
      await ready(player);
    }

    const start = host.page.getByRole("button", { name: "Start Game" });
    await expect(start).toBeEnabled();
    await start.click();
    for (const player of players) {
      await expect(player.page).toHaveURL(new RegExp(`/r/${code}/table$`));
      await expect(player.page.locator('[data-testid^="board-"]')).toHaveCount(6);
      const board = player.page.getByTestId("own-board").locator('[data-testid^="board-"]');
      player.seat = Number(((await board.getAttribute("data-testid")) ?? "").slice(6));
      expect(player.seat).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(players.map((player) => player.seat)).size).toBe(6);

    await playToSurfaces(players, milestones);

    expect(milestones.tokenSeen, "a public Smoke token").toBe(true);
    expect(milestones.reactionSeen, "a Psychic Probe reaction Decision").toBe(true);
    expect(milestones.extraTurnSeen, "a Freeze Time extra-turn Decision").toBe(true);
    expect(milestones.extraTurnVerified, "the queued extra turn actually opened").toBe(true);
    expect(milestones.revived, "an It Has a Child! revival").toBe(true);

    // The revival happened while the Game was still live (the crown is later).
    expect(players.some((player) => isOnResult(player.page))).toBe(false);

    // The browser received neither the deck order nor a Room cookie token.
    const tokens: string[] = [];
    for (const player of players) {
      const cookies = await player.context.cookies();
      for (const cookie of cookies) {
        if (cookie.name === "kot_room") {
          tokens.push(cookie.value);
        }
      }
    }
    expect(tokens).toHaveLength(6);
    expect(new Set(tokens).size).toBe(6);
    for (const player of players) {
      assertRedacted(player, tokens);
    }
  } finally {
    for (const player of players) {
      await player.context.close();
    }
  }
});
