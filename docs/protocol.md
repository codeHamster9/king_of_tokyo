# State and protocol

One WebSocket per Operator. The browser sends Commands and receives Snapshots; it never applies a Command locally (ADR-0009). Identity is the Room-scoped token cookie (ADR-0010), and the Room is addressed by its 6-character join code (ADR-0015).

The sections below describe the **v1 wire**. The server speaks v2 (documented at the end of this file) since `IDA-29`; the v1 exports in `@kot/protocol` remain only so the web client keeps compiling until `IDA-30` moves it. No process speaks both versions at runtime.

## Envelope

```ts
type Command = { expectedVersion: number } & (
  | { type: "claimMonster"; monsterId: string }
  | { type: "releaseMonster" }
  | { type: "setReady"; ready: boolean }
  | { type: "startGame" }
  | { type: "kick"; seat: number }
  | { type: "roll"; reroll: number[] }
  | { type: "commitRoll" }
  | { type: "buy"; slot: 0 | 1 | 2 }
  | { type: "sweep" }
  | { type: "endTurn" }
  | { type: "answerPrompt"; promptId: string; choice: "stay" | "leave" }
);

type Message =
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "error"; code: ErrorCode; message: string; snapshot?: Snapshot };
```

`expectedVersion` is the `snapshot.version` the sender last saw. A mismatch is `stale_version`, answered with the current Snapshot. Every accepted Command and every clock event bumps `version` and broadcasts a Snapshot to every connected Operator. Snapshots are full, never deltas.

## Snapshot

```ts
type Face = "1" | "2" | "3" | "heart" | "energy" | "smash";
// Bay is modeled by ADR-0006; v1 Games never place a Monster there.
type Place = "outside" | "city" | "bay";

interface Snapshot {
  version: number;
  serverTime: string;            // ISO 8601
  contentPack: string;           // "base-v1"
  room: RoomView;
  game: GameView | null;
  you: YouView;
}

interface RoomView {
  code: string;                  // 6-char Crockford base32; I/L read as 1, O as 0
  phase: "lobby" | "playing";
  hostSeat: number;
  gameNumber: number;            // 0 before the first Game
  seats: RoomSeat[];             // exactly 4; empty slots have occupied=false
  lastResult: ResultView | null; // set at the crown, cleared on startGame
}

interface RoomSeat {
  seat: number;                  // 0..3
  occupied: boolean;
  monsterId: string | null;      // claim for the next Game
  ready: boolean;
  connected: boolean;
}

interface ResultView {
  winnerSeat: number | null;     // null only if every Monster died at once
  standings: {
    seat: number;
    monsterId: string;
    vp: number;
    life: number;
    eliminated: boolean;
  }[];
}

interface GameView {
  phase: "awaitingRoll" | "awaitingYield" | "buying";
  firstSeat: number;
  turn: { seat: number; number: number };
  monsters: MonsterView[];       // by seat, clockwise; eliminated Monsters stay
  dice: Face[];                  // empty before the first roll, then one per die
  diceCount: number;             // acting Seat's pool: 6 + Extra Head, capped at 8
  rollsUsed: 0 | 1 | 2 | 3 | 4;  // Giant Brain grants a fourth throw
  throwsPerTurn: number;         // acting Seat's maximum: 3 + Giant Brain
  prompt: PromptView | null;     // v1 has at most one, for Yield
  shop: (string | null)[];       // three card ids; null when the deck is empty
  shopCosts: (number | null)[];  // effective cost per slot for the acting Seat; null when sold out
  deckCount: number;             // never the deck order
  discard: string[];             // card ids, public and in discard order
}

interface MonsterView {
  seat: number;
  monsterId: string;
  life: number;
  maxLife: number;
  vp: number;
  energy: number;
  place: Place;
  keeps: string[];               // card ids, acquisition order
  eliminated: boolean;
}

interface PromptView {
  id: string;
  seat: number;                  // the Operator who must answer
  kind: "yield";
  deadline: string;              // ISO 8601, the server's absolute deadline
  attack: number;                // raw Smash/Attack size that caused the Wound
  wounds: number;                // Life the defender actually lost
}

interface YouView {
  seat: number;
  isHost: boolean;
  isYourTurn: boolean;
  canAnswerPrompt: boolean;
}
```

The dice the roller is *keeping* are not in the Snapshot. Selection is local UI state until the next `roll`; `reroll` names the dice to throw, so the server never needs a keep flag.

## Phases

| From | Command | To | Notes |
|---|---|---|---|
| lobby | `startGame` | `awaitingRoll` | Host; 2–4 occupied Seats; all Ready |
| `awaitingRoll` | `roll` | `awaitingRoll` | up to 3 throws |
| `awaitingRoll` | `commitRoll` | `awaitingYield` or `buying` | apply numbers, Energy, Hearts, Attack, Yield, entry |
| `awaitingYield` | `answerPrompt` | `buying` | stay, or leave and let the attacker enter |
| `awaitingYield` | 30 s timeout | `buying` | defaults to stay (ADR-0005) |
| `buying` | `buy` / `sweep` | `buying` | repeatable |
| `buying` | `endTurn` | `awaitingRoll` | 20 VP check, advance, start-of-turn Tokyo VP |

`commitRoll` is atomic against the Place held when it was sent: the batch resolves in a fixed order, the defender answers Yield after the Wounds, and entry is the last action (ADR-0012). A prompt is issued only if a Monster in Tokyo took at least one Wound and survived.

A crown — 20 VP at `endTurn`, or one living Monster at any moment — destroys the Game: `room.phase` returns to `lobby`, `game` becomes `null`, `lastResult` is set, Ready is cleared, claims are kept, and the next `startGame` re-randomizes the first Seat.

## Commands

**Room** (lobby only):

- `claimMonster` — Seat free of that Monster; sets the claim and clears Ready.
- `releaseMonster` — clears the claim and Ready.
- `setReady` — `true` requires a claimed Monster.
- `startGame` — Host only; 2–4 occupied Seats, every Operator Ready, every Seat claimed.
- `kick` — Host only; another occupied Seat; frees it and revokes the token.

**Game**:

- `roll` — your turn, `awaitingRoll`, fewer than 3 throws. On the first throw `reroll` is empty and all dice are thrown; afterwards it is a non-empty set of distinct indices.
- `commitRoll` — your turn, `awaitingRoll`, at least one throw. Applies the batch and either opens a Yield prompt or the buy step.
- `answerPrompt` — the prompt’s Seat, matching `promptId`, before the deadline.
- `buy` — your turn, `buying`, occupied slot, enough Energy. Card cost is reduced by Alien Metabolism, floored at 0.
- `sweep` — your turn, `buying`, 2 Energy, at least one Shop card.
- `endTurn` — your turn, `buying`. 20 VP check, then the next living Seat.

A purchase that eliminates the buyer ends their turn; a purchase or Attack that leaves one living Monster crowns it immediately.

## Redaction

- Deck order never leaves the server; only `deckCount`.
- Shop, effective Shop costs, discard, Keep cards, every Monster stat, and the pending prompt are public.
- Dice pool, throws per Turn, and Shop costs are derived by the server for the acting Seat; the browser never recomputes them.
- Tokens never appear in a Snapshot.
- `you` is the only per-Operator block; everything else is identical for every recipient.

## Room creation

Codes are Crockford base32: case-insensitive, and `I`/`L` normalize to `1` and `O` to `0` on every join path (`normalizeRoomCode` in `@kot/protocol`).

`POST /rooms` creates a Room, sets the Room-scoped token cookie, and returns `201 { "code": "ABC123" }`. The creator is Host and occupies the first free Seat. Creation is HTTP, not a Command: no `expectedVersion`, no Snapshot.

If the process already holds `MAX_ROOMS` (default 200), creation fails with `503 room_capacity` and creates neither a Room nor a token, so the browser can retry later without cleaning up. A generated code that collides with a live Room is regenerated; a few collisions in a row are also `503 room_capacity` rather than an unbounded retry loop.

A non-Host joining an existing Room opens the socket without a cookie: the first successful handshake mints a Room-scoped token, takes the first free Seat, and returns `Set-Cookie` on the 101 response. An existing token reconnects to its Seat. A token revoked by `kick` is rejected rather than minting a second Seat for the same browser.

## Errors

`stale_version`, `not_seated`, `not_host`, `illegal_phase`, `not_your_turn`, `illegal_roll`, `illegal_purchase`, `unknown_prompt`, `seat_taken`, `unknown_command`.

Join-time failures — Room full, Game already running, unknown code — reject the WebSocket handshake, not a Command. Room-creation failures are HTTP status codes; `room_capacity` is never sent as a Command error.

The handshake upgrades and then closes immediately with an application close code, so the browser can read the reason from its `close` event:

| Code | Reason | Meaning |
|---|---|---|
| `4404` | `unknown_room` | no Room at that code, or it was destroyed |
| `4409` | `room_full` | all four Seats are occupied |
| `4410` | `game_in_progress` | a Game is running and the token is unknown |
| `4403` | `token_revoked` | the Room revoked this token (kick or Abandon) |

A plain HTTP `GET /r/:code/ws` returns `404` and never mints a Seat or a token.

## Server-only state

- `deck: CardId[]` in shuffled order and the RNG that produced it.
- `token → Operator` and `Operator → sockets`.
- Yield deadlines and Abandon grace timers, and the Room’s empty-since timestamp.
- The engine is pure (ADR-0008): `step(game, command)` returns the next Game and any Prompt; clocks, sockets, and tokens live in the server around it.

## Lifecycle edges

- **Reconnect** with a live token attaches the socket, sets `connected`, cancels Abandon, and sends the current Snapshot.
- **Abandon** after 60 s removes the Operator, frees the Seat, eliminates its Monster if a Game is running, revokes the token, and passes Host clockwise. The last standing Monster crowns immediately.
- **Kick** is lobby-only; it frees the Seat, clears the claim and Ready, and revokes the token.
- **Crown** keeps the Room alive for a rematch; the Game object is gone and lobby controls are live immediately. `lastResult` holds the frozen standings and is cleared by the next `startGame`; the browser renders it at `/r/:code/result` with no extra wire state.
- **Empty Room** — no connected Operators for 10 minutes — is destroyed, and a restart destroys every Room.

## Protocol v2 (spoken by the server)

`@kot/protocol` exports v2 as the `v2` namespace, plus named types (`SnapshotV2`, `CommandV2`, `Decision`, `DecisionResponse`, `PrivateView`). v2 shares `normalizeRoomCode` and the join close codes with v1. The server speaks v2; the web client still uses the v1 names above until `IDA-30`, and no process speaks both versions at runtime.

### Envelope

```ts
type CommandV2 = { expectedVersion: number } & (
  | /* the v1 Room and Game Commands, except the additions below */
  | { type: "buy"; slot: 0 | 1 | 2; energy?: number } // Battery Monster load
  | { type: "answerDecision"; decisionId: string; response: "stay" | "leave" }
);

type ServerMessageV2 =
  | { type: "snapshot"; snapshot: SnapshotV2 }
  | { type: "error"; code: ErrorCode; message: string; snapshot?: SnapshotV2 };
```

`expectedVersion` and `stale_version` work exactly as in v1: a mismatch returns the current Snapshot and mutates nothing, and every accepted Command or clock event bumps `version` and broadcasts a full, personalized Snapshot. `answerDecision` replaces `answerPrompt`; a Decision's `id` identifies which pause is being answered.

### Snapshot

```ts
interface SnapshotV2 {
  version: number;
  serverTime: string;            // ISO 8601
  contentPack: "base-v2";
  room: RoomViewV2;
  game: GameViewV2 | null;
  you: YouViewV2;
}

interface RoomViewV2 {
  code: string;
  phase: "lobby" | "playing";
  hostSeat: number;
  gameNumber: number;
  seats: RoomSeatV2[];           // exactly 6; empty slots have occupied=false
  lastResult: ResultView | null;
}

interface RoomSeatV2 {
  seat: number;                  // 0..5
  occupied: boolean;
  monsterId: string | null;
  ready: boolean;
  connected: boolean;
}

interface GameViewV2 {
  phase: "awaitingRoll" | "awaitingYield" | "buying";
  firstSeat: number;
  turn: { seat: number; number: number };
  monsters: MonsterView[];
  dice: Face[];
  diceCount: number;
  rollsUsed: 0 | 1 | 2 | 3 | 4;
  throwsPerTurn: number;
  decisions: Decision[];         // every pending Decision; may be several
  shop: (string | null)[];
  shopCosts: (number | null)[];
  deckCount: number;             // never the deck order
  discard: string[];
}

interface YouViewV2 {
  seat: number;
  isHost: boolean;
  isYourTurn: boolean;
  canAnswerDecision: boolean;
  private: PrivateView;          // hidden knowledge; never sent to others
}

interface PrivateView {
  peekedCardIds: string[];       // v2.0 sends []; v2.1 fills it in
}
```

`awaitingYield` is retained while Yield Decisions are pending; v2.1 reactions add pauses without adding public phases. A 5–6 player Attack can issue two Yield Decisions in one batch, one per defended Tokyo place.

### Decisions

```ts
type Decision = {
  id: string;
  seat: number;                  // the Operator who must answer
  kind: "yield";
  deadline: string;              // ISO 8601, absolute server deadline
  payload: { attack: number; wounds: number; place: "city" | "bay" };
  responses: ("stay" | "leave")[];
};
```

Every Decision is public in `game.decisions`, carries its own absolute deadline, and lists the responses it allows (ADR-0023). Yield decisions keep the 30-second mandatory clock; an unanswered Decision defaults to `stay`. The server also exposes the 15-second optional class for v2.1 reactions, which will default to pass. The web shows one modal per Operator, earliest deadline first. Future kinds extend the `Decision` union and the response list rather than adding new Commands.

Room rules differ from the v1 section only in size: `startGame` needs 2–6 occupied Seats (every Seat claimed and Ready), and Rooms hold six Seats. A seventh join is `room_full`; `kick` stays lobby-only and `buy` may carry the Battery Monster's `energy` load.

### Redaction and errors

- Deck order and tokens never appear in a v2 Snapshot; only `deckCount` crosses the socket.
- `game` is identical for every recipient; `you` is the only personalized block, and hidden knowledge lives in `you.private` (ADR-0019, ADR-0023).
- `unknown_decision` replaces `unknown_prompt`. The remaining error codes and the join close codes are unchanged.
