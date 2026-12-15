import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

/**
 * The v2.0 release gate from `docs/v2-plan.md`: five real browsers play one
 * seeded Game with Tokyo City and Tokyo Bay, exercise both City and Bay Yield
 * Decisions in a single Attack, watch the Bay close when the table drops to
 * four living Monsters, and rematch with claims kept.
 *
 * The server is started by Playwright with `RNG_SEED=967`, so the first Seat,
 * the dice, and the Shop order are fixed. The flow never sleeps: every wait is
 * a rendered state, and an explicit action cap fails loudly instead of hanging.
 *
 * The fixed strategy mirrors the engine scenario that chose the seed:
 * - Outside Tokyo, commit the first throw (no rerolls) — quick, low damage.
 * - In Tokyo, keep every Smash and reroll the rest for maximum damage.
 * - Buy nothing; end the turn after the buy step.
 * - On the first two-Decision batch: the City defender stays, the Bay defender
 *   leaves (so the Attack exercises both answers and the attacker takes the
 *   vacated Bay). Every later Yield answer stays, keeping both Places occupied
 *   until the first elimination closes the Bay.
 *
 * With seed 967 the seeded sequence is: Seat 4 attacks first without a Claw;
 * Seat 1 takes City on turn 3; Seat 2 attacks City on turn 4 and takes the Bay
 * when Seat 1 stays; turn 5 opens the City and Bay Decisions together; the
 * first elimination lands on turn 12; the crown follows by elimination. The
 * only detail not discovered from the DOM is the per-Room seed itself; every
 * turn, Place, and control is read back from the rendered table so a rules
 * change surfaces as a locator failure, not a wrong pass.
 */
const BASE_URL = "http://127.0.0.1:3000";
const STEP_TIMEOUT = 15_000;
const ACTION_CAP = 300;
const MONSTERS = ["Alienoid", "Cyber Bunny", "Gigazaur", "Kraken", "Meka Dragon"] as const;

interface Player {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly frames: string[];
  seat: number;
}

interface Dice {
  readonly label: string;
  readonly face: string;
  readonly pressed: boolean;
}

interface BoardState {
  readonly seat: number;
  readonly place: string;
  readonly eliminated: boolean;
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

/** The board hooks carry the public Game state on every table. */
async function readBoards(page: Page): Promise<BoardState[]> {
  const boards = page.locator('[data-testid^="board-"]');
  const count = await boards.count();
  const states: BoardState[] = [];
  for (let index = 0; index < count; index += 1) {
    const board = boards.nth(index);
    const testId = (await board.getAttribute("data-testid")) ?? "";
    const seat = Number(testId.slice("board-".length));
    states.push({
      seat,
      place: (await board.getAttribute("data-place")) ?? "",
      eliminated: (await board.getAttribute("data-eliminated")) === "true",
    });
  }
  return states.sort((left, right) => left.seat - right.seat);
}

function boardOf(boards: readonly BoardState[], seat: number): BoardState {
  const board = boards.find((candidate) => candidate.seat === seat);
  if (board === undefined) {
    throw new Error(`no board for seat ${seat}`);
  }
  return board;
}

/** The acting Seat is the board carrying the "Acting" badge. */
async function readActingSeat(page: Page): Promise<number> {
  const acting = page.locator('[data-testid^="board-"]').filter({ hasText: "Acting" });
  await expect(acting).toHaveCount(1);
  const testId = (await acting.getAttribute("data-testid")) ?? "";
  return Number(testId.slice("board-".length));
}

async function ownPlace(player: Player): Promise<string | null> {
  const board = player.page.getByTestId("own-board").locator('[data-testid^="board-"]');
  if ((await board.count()) === 0) {
    return null;
  }
  return board.first().getAttribute("data-place");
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

async function readThrowCount(page: Page): Promise<number> {
  const text = await page.getByText(/^throw \d+ of \d+$/).textContent();
  const match = text === null ? null : /^throw (\d+) of \d+$/.exec(text);
  if (match?.[1] === undefined) {
    throw new Error(`could not read the throw counter from "${text ?? "nothing"}"`);
  }
  return Number(match[1]);
}

async function waitForCondition(check: () => Promise<boolean>, message: string): Promise<void> {
  await expect.poll(check, { message, timeout: STEP_TIMEOUT }).toBe(true);
}

async function pendingDecisionPages(players: readonly Player[]): Promise<Player[]> {
  const pending: Player[] = [];
  for (const player of players) {
    if (await player.page.getByTestId("decision-modal").isVisible()) {
      pending.push(player);
    }
  }
  return pending;
}

async function findRoller(players: readonly Player[]): Promise<Player | null> {
  for (const player of players) {
    const roll = player.page.getByRole("button", { name: "Roll", exact: true });
    if ((await roll.isVisible()) && (await roll.isEnabled())) {
      return player;
    }
  }
  return null;
}

async function findCommitter(players: readonly Player[]): Promise<Player | null> {
  for (const player of players) {
    const commit = player.page.getByRole("button", { name: "Commit", exact: true });
    if ((await commit.isVisible()) && (await commit.isEnabled())) {
      return player;
    }
  }
  return null;
}

async function findEndTurn(players: readonly Player[]): Promise<Player | null> {
  for (const player of players) {
    const endTurn = player.page.getByRole("button", { name: "End Turn", exact: true });
    if ((await endTurn.isVisible()) && (await endTurn.isEnabled())) {
      return player;
    }
  }
  return null;
}

/** Waits until Commit has opened a Yield, the buy step, or the result screen. */
async function waitForCommitOutcome(players: readonly Player[]): Promise<void> {
  await expect
    .poll(
      async () => {
        if (players.some((player) => isOnResult(player.page))) {
          return "result";
        }
        if ((await pendingDecisionPages(players)).length > 0) {
          return "yield";
        }
        if ((await findEndTurn(players)) !== null) {
          return "buying";
        }
        return "pending";
      },
      { message: "waiting for Commit to open a Yield or the buy step", timeout: STEP_TIMEOUT },
    )
    .not.toBe("pending");
}

async function waitForNextTurnOrCrown(players: readonly Player[]): Promise<void> {
  await expect
    .poll(
      async () => {
        if (players.some((player) => isOnResult(player.page))) {
          return "result";
        }
        return (await findRoller(players)) === null ? "pending" : "next";
      },
      { message: "waiting for the next turn or the crown", timeout: STEP_TIMEOUT },
    )
    .not.toBe("pending");
}

interface Milestones {
  bothYields: boolean;
  bayClosure: boolean;
}

/**
 * Plays the seeded Game to the crown. Turns are discovered from enabled
 * controls; the only scripted part is the first two-Decision batch, which must
 * exercise one stay and one leave.
 */
async function playToCrown(players: readonly Player[]): Promise<Milestones> {
  const observer = players[0];
  if (observer === undefined) {
    throw new Error("the flow needs five players");
  }
  const milestones: Milestones = { bothYields: false, bayClosure: false };
  let lastBaySeat: number | null = null;

  for (let step = 0; step < ACTION_CAP; step += 1) {
    if (players.some((player) => isOnResult(player.page))) {
      return milestones;
    }

    const boards = await readBoards(observer.page);
    const living = boards.filter((board) => !board.eliminated);
    const bay = boards.find((board) => board.place === "bay");
    if (bay !== undefined) {
      lastBaySeat = bay.seat;
    }

    // Step 3: the first elimination drops the table to four living Monsters.
    // If the Attack wounded a surviving Bay defender, the closer waits for that
    // Yield set, so only claim closure once no board is in the Bay (ADR-0025).
    if (
      !milestones.bayClosure &&
      living.length === 4 &&
      boards.some((board) => board.eliminated) &&
      !boards.some((board) => board.place === "bay")
    ) {
      // The Bay node is gone, not merely unoccupied, at four living Monsters.
      await expect(observer.page.getByTestId("tokyo-bay")).toHaveCount(0);
      await expect(observer.page.locator('[data-testid^="board-"][data-place="bay"]')).toHaveCount(
        0,
      );
      if (lastBaySeat === null) {
        throw new Error("the Bay closed without a displaced occupant");
      }
      const displaced = boardOf(boards, lastBaySeat);
      expect(displaced.eliminated).toBe(false);
      expect(displaced.place).not.toBe("bay");
      // ADR-0025: City if it is free, otherwise Outside.
      const otherCity = boards.some(
        (board) => board.place === "city" && board.seat !== lastBaySeat,
      );
      expect(displaced.place).toBe(otherCity ? "outside" : "city");
      expect(boards.filter((board) => board.eliminated)).toHaveLength(1);
      milestones.bayClosure = true;
    }

    const pending = await pendingDecisionPages(players);
    if (pending.length > 0) {
      if (pending.length === 2 && !milestones.bothYields) {
        await answerFirstBothYieldBatch(players, pending, observer);
        milestones.bothYields = true;
        continue;
      }
      for (const defender of pending) {
        await defender.page.getByRole("button", { name: "Stay", exact: true }).click();
        await expect(defender.page.getByTestId("decision-modal")).toHaveCount(0);
      }
      continue;
    }

    const roller = await findRoller(players);
    if (roller !== null) {
      await roller.page.getByRole("button", { name: "Roll", exact: true }).click();
      await expect(roller.page.getByRole("button", { name: /^Die 1: / })).toBeVisible();
      await expect(roller.page.getByText(/^throw 1 of \d+$/)).toBeVisible();
      continue;
    }

    const committer = await findCommitter(players);
    if (committer !== null) {
      const place = await ownPlace(committer);
      const dice = await readDice(committer.page);
      const canReroll =
        place !== "outside" && dice.some((die) => die.face !== "Smash") && dice.length > 0;
      if (canReroll) {
        await keepSmashes(committer.page);
        const reroll = committer.page.getByRole("button", { name: "Reroll", exact: true });
        if ((await reroll.isVisible()) && (await reroll.isEnabled())) {
          const nextThrow = (await readThrowCount(committer.page)) + 1;
          await reroll.click();
          await expect(
            committer.page.getByText(new RegExp(`^throw ${nextThrow} of \\d+$`)),
          ).toBeVisible();
          continue;
        }
      }
      await committer.page.getByRole("button", { name: "Commit", exact: true }).click();
      await waitForCommitOutcome(players);
      continue;
    }

    const endTurn = await findEndTurn(players);
    if (endTurn !== null) {
      await endTurn.page.getByRole("button", { name: "End Turn", exact: true }).click();
      await waitForNextTurnOrCrown(players);
      continue;
    }

    // No control is enabled yet: a Snapshot is still arriving. Poll for the
    // next rendered control rather than sleeping.
    await expect
      .poll(
        async () => {
          if (players.some((player) => isOnResult(player.page))) {
            return "result";
          }
          if ((await pendingDecisionPages(players)).length > 0) {
            return "decisions";
          }
          if ((await findRoller(players)) !== null) {
            return "roll";
          }
          if ((await findCommitter(players)) !== null) {
            return "commit";
          }
          if ((await findEndTurn(players)) !== null) {
            return "endTurn";
          }
          return "pending";
        },
        { message: "waiting for the next table control", timeout: STEP_TIMEOUT },
      )
      .not.toBe("pending");
  }

  throw new Error(
    `the seeded five-player Game did not reach a result within ${ACTION_CAP} actions`,
  );
}

/**
 * The one Attack that wounds City and Bay together. Both defenders own their
 * modal; answering City must leave Bay's modal open. City stays, Bay leaves,
 * and the attacker then takes the vacated Bay (ADR-0023, ADR-0025).
 */
async function answerFirstBothYieldBatch(
  players: readonly Player[],
  pending: readonly Player[],
  observer: Player,
): Promise<void> {
  const [first, second] = pending;
  if (first === undefined || second === undefined) {
    throw new Error("expected exactly two pending Yield Decisions");
  }
  const firstPlace = await ownPlace(first);
  const cityDefender = firstPlace === "city" ? first : second;
  const bayDefender = firstPlace === "city" ? second : first;
  expect(await ownPlace(cityDefender)).toBe("city");
  expect(await ownPlace(bayDefender)).toBe("bay");

  // Each defender has exactly one queued Decision; everyone else sees two
  // non-blocking banners and no dialog.
  for (const defender of pending) {
    const badge = defender.page.getByTestId("decision-pending");
    await expect(badge).toBeVisible();
    await expect(badge).toHaveAttribute("data-count", "1");
    await expect(defender.page.getByTestId("decision-queue")).toHaveCount(0);
  }
  for (const other of players.filter((player) => !pending.includes(player))) {
    await expect(other.page.getByTestId("decision-banner")).toHaveCount(2);
    await expect(other.page.getByTestId("decision-modal")).toHaveCount(0);
  }

  await cityDefender.page.getByRole("button", { name: "Stay", exact: true }).click();
  await expect(cityDefender.page.getByTestId("decision-modal")).toHaveCount(0);
  // The other defender's Decision is independent and still waiting.
  await expect(bayDefender.page.getByTestId("decision-modal")).toBeVisible();
  await bayDefender.page.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(bayDefender.page.getByTestId("decision-modal")).toHaveCount(0);

  const attacker = await readActingSeat(observer.page);
  const citySeat = await seatOf(cityDefender);
  const baySeat = await seatOf(bayDefender);
  await waitForCondition(async () => {
    const boards = await readBoards(observer.page);
    return (
      boardOf(boards, citySeat).place === "city" &&
      boardOf(boards, baySeat).place === "outside" &&
      boardOf(boards, attacker).place === "bay"
    );
  }, "the set resolution moved the attacker into the vacated Bay");
}

/** The Seat of the Monster on a defender's own board. */
async function seatOf(player: Player): Promise<number> {
  const board = player.page.getByTestId("own-board").locator('[data-testid^="board-"]');
  const testId = (await board.first().getAttribute("data-testid")) ?? "";
  return Number(testId.slice("board-".length));
}

function assertRedacted(player: Player, tokens: readonly string[]): void {
  expect(player.frames.length).toBeGreaterThan(0);
  expect(player.seat).toBeGreaterThanOrEqual(0);
  let snapshots = 0;
  for (const frame of player.frames) {
    // Deck order and Room tokens never cross the socket.
    expect(frame).not.toContain('"deck":');
    for (const token of tokens) {
      expect(frame).not.toContain(token);
    }
    // Hidden knowledge lives only in this Operator's `you` block. v2.0 sends
    // no peeked cards, so a non-empty list would be another Operator's data.
    expect((frame.match(/"you":/g) ?? []).length).toBe(1);
    expect(frame).not.toMatch(/"peekedCardIds":\s*\[\s*"/);

    const parsed = JSON.parse(frame) as {
      type?: unknown;
      snapshot?: {
        game?: Record<string, unknown> | null;
        you?: { seat?: unknown; private?: { peekedCardIds?: unknown } };
      };
    };
    if (parsed.type !== "snapshot" || parsed.snapshot === undefined) {
      continue;
    }
    snapshots += 1;
    const snapshot = parsed.snapshot;
    expect(snapshot.you?.seat).toBe(player.seat);
    expect(snapshot.you?.private?.peekedCardIds).toEqual([]);

    const game = snapshot.game;
    if (game === null || game === undefined) {
      continue;
    }
    expect(Object.hasOwn(game, "deck")).toBe(false);
    expect(Object.hasOwn(game, "private")).toBe(false);
    expect(Object.hasOwn(game, "you")).toBe(false);
    expect(typeof game.deckCount).toBe("number");
    expect(typeof game.diceCount).toBe("number");
    expect(typeof game.throwsPerTurn).toBe("number");
    expect(game.shopCosts).toHaveLength(3);
  }
  expect(snapshots).toBeGreaterThan(0);
}

test("five browsers play a seeded Bay Game through two Yields, Bay closure, and a rematch", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const players: Player[] = [];
  for (let index = 0; index < 5; index += 1) {
    players.push(await newPlayer(browser));
  }
  const [host, ...guests] = players;
  if (host === undefined) {
    throw new Error("the flow needs a host");
  }

  try {
    // 1. Create, join, claim five distinct Monsters, Ready, start.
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
    }
    // Five Seats, five boards, and the Bay because five Monsters are alive.
    for (const player of players) {
      await expect(player.page.locator('[data-testid^="board-"]')).toHaveCount(5);
      await expect(player.page.getByTestId("tokyo-city")).toBeVisible();
      await expect(player.page.getByTestId("tokyo-bay")).toBeVisible();
      const ownBoard = player.page.getByTestId("own-board").locator('[data-testid^="board-"]');
      player.seat = Number(((await ownBoard.getAttribute("data-testid")) ?? "").slice(6));
      expect(player.seat).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(players.map((player) => player.seat)).size).toBe(5);

    // 6. A hard refresh of the table path serves the SPA and reconnects.
    const refreshTarget = host.page;
    const response = await refreshTarget.goto(`/r/${code}/table`);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["content-type"]).toContain("text/html");
    await expect(refreshTarget.getByTestId("tokyo-region")).toBeVisible();
    await expect(refreshTarget.locator('[data-testid^="board-"]')).toHaveCount(5);
    const refreshedSeat = await refreshTarget
      .getByTestId("own-board")
      .locator('[data-testid^="board-"]')
      .getAttribute("data-testid");
    expect(refreshedSeat).toBe(`board-${host.seat}`);

    // 2–5. Play to the crown, then result, lobby, and a rematch.
    const milestones = await playToCrown(players);
    expect(milestones.bothYields).toBe(true);
    expect(milestones.bayClosure).toBe(true);

    for (const player of players) {
      await expect(player.page).toHaveURL(new RegExp(`/r/${code}/result$`));
      const winnerHeading = player.page.getByRole("heading", {
        name: /^(Alienoid|Cyber Bunny|Gigazaur|Kraken|Meka Dragon) wins$/,
      });
      await expect(winnerHeading).toBeVisible();
      const standings = player.page.getByRole("table", { name: "Standings" });
      await expect(standings).toBeVisible();
      await expect(standings.getByRole("row")).toHaveCount(6);
      await expect(standings.locator("tbody tr").first().locator("td").first()).toHaveText("1");
    }

    for (const player of players) {
      await player.page.getByRole("link", { name: "Back to lobby" }).click();
      await expect(player.page).toHaveURL(new RegExp(`/r/${code}/lobby$`));
      for (const [index, monster] of MONSTERS.entries()) {
        await expect(
          player.page.getByRole("article", { name: `Seat ${index + 1}: ${monster}` }),
        ).toBeVisible();
      }
    }

    // Claims survive the crown; the rematch needs only Ready.
    for (const player of players) {
      await ready(player);
    }
    await expect(start).toBeEnabled();
    await start.click();
    for (const player of players) {
      await expect(player.page).toHaveURL(new RegExp(`/r/${code}/table$`));
      await expect(player.page.locator('[data-testid^="board-"]')).toHaveCount(5);
      await expect(player.page.getByTestId("tokyo-bay")).toBeVisible();
      await expect(player.page.getByTestId("tokyo-bay")).toHaveAttribute("data-occupied", "false");
    }

    // 5. The browser never receives the deck order, a token, or another
    // Operator's `you.private` block.
    const tokens: string[] = [];
    for (const player of players) {
      const cookies = await player.context.cookies();
      for (const cookie of cookies) {
        if (cookie.name === "kot_room") {
          tokens.push(cookie.value);
        }
      }
    }
    expect(tokens).toHaveLength(5);
    expect(new Set(tokens).size).toBe(5);
    for (const player of players) {
      assertRedacted(player, tokens);
    }
  } finally {
    for (const player of players) {
      await player.context.close();
    }
  }
});
