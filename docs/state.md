# State ownership

One writer — the server — and one read-only copy per browser: the latest Snapshot. The browser never applies a Command, never computes a rule, and never reconciles.

```
Browser A ── Command { expectedVersion: 12 } ──▶ Server ── step() ──▶ Game'
Browser A ◀── Snapshot { version: 13, you } ────┤
Browser B ◀── Snapshot { version: 13, you } ────┘
```

Wire shape and redaction rules are in `protocol.md`; this file is about who owns which state and how it changes.

## Backend

| Layer | Holds | Mutability |
|---|---|---|
| Engine `GameState` | deck order, Shop, discard, Monsters, turn, phase, dice, Decisions and pending pauses, elimination order | **immutable**; `step()` returns a new Game |
| `Room` | code, `hostSeat`, seats/claims/Ready/`connected`, `game` reference, `gameNumber`, `lastResult`, `version`, `decisionDeadlines`, `emptySince`, `revokedTokens` | one mutable record, written by `applyCommand()` |
| Identity | `token → Operator`, `Operator → sockets` | mutable maps |
| Policy | Decision deadlines (`decisionDeadlines`), Abandon deadline, `emptySince` | deadlines plus timers |

The server speaks protocol v2 (`docs/protocol.md`), and the web client speaks the same v2 wire since `IDA-30`. Everything below about the write path is version-neutral.

The engine is pure: `step(game, command, pack, rng)` never mutates its input, never reads the clock, never touches a socket (ADR-0020). The Room is the thin shell around it. A legal Command swaps `room.game` for the returned Game, increments `room.version`, and reconciles timers.

### Write path

```
WS frame
 → Zod parse
 → room = rooms.get(code); token → operator → seat
 → expectedVersion === room.version?   else stale_version + current Snapshot
 → authorize (seat, phase, turn, Host)
 → game' = step(room.game, translate(frame), pack, rng)
 → room.game = game'; room.version++
 → policy.reconcile(room)              // new Yield deadline, cancel stale timers
 → for each viewer: snapshot(room, viewer) → send
```

Node is single-threaded and this block contains no `await`, so a timer cannot interleave between the version check and the broadcast. If a handler ever needs I/O, do it after the broadcast, never inside the critical section.

The version check runs **before** authorization: a stale Command is answered as `stale_version` even when it would also be illegal, with the current Snapshot and no mutation.

Errors do **not** bump the version: an illegal Command or a stale one leaves the state untouched. `stale_version` is the one error that also returns the current Snapshot, because the sender is demonstrably behind.

### Clock events

Policy edits the same state through the same apply path:

| Event | Change |
|---|---|
| Decision deadline (30 s mandatory; 15 s optional) | re-check that Decision is still pending, apply its documented default (`stay` or `pass`) for its Seat, version++, broadcast |
| Socket closes | `connected = false`, version++ so others see it, start the 60 s Abandon |
| Reconnect inside grace | cancel Abandon, `connected = true`, version++, send the current Snapshot |
| Abandon deadline (60 s) | remove the Operator, free the Seat, eliminate the Monster, pass Host, version++, broadcast |
| Crown | `lastResult`, `game = null`, `phase = lobby`, Ready cleared, version++, broadcast |
| Empty Room (10 min) | destroy the Room; nothing to broadcast |

`eliminateMonster(game, seat)` is the engine’s policy-only transition: the server calls it when an Abandon deadline fires (ADR-0011, ADR-0020). It is not a Command and has no wire form; the outcome is the same as reaching 0 Life, including the last-standing crown.

The Room’s `connected` flag is a projection of its socket set, but it lives in the Room record so it participates in the version and the Snapshot like any other state. `decisionDeadlines` maps each pending Decision id to the server’s absolute deadline and is the only source for `decision.deadline`; an unexpectedly missing entry falls back to `serverTime`, never a re-derived 30 s rule. Several Decisions may be pending — City and Bay Yields, or a v2.1 choice alongside a Yield — so the policy runs one timer each, at 30 s for mandatory kinds and 15 s for optional ones.

### Redaction

`snapshot(room, viewer)` copies the public projection, omits the deck, and adds that viewer’s `you` block. The engine’s Game — deck order and peeks included — never crosses the socket except through public table state (Monsters, tokens, Shields, extra turns) and `you.private.peekedCardIds`, which is filled only for the Operator who owns the peek.

Nothing is persisted. A restart drops the Room map; the next join or reconnect gets “room gone”.

## Frontend

One external store, four fields:

```ts
{
  snapshot: Snapshot | null;
  pending: boolean;
  connection: "connecting" | "open" | "closed";
  closeReason: CloseReason | null;
}
```

- **`snapshot` is the whole game.** A message replaces it wholesale when `version` is greater than the current one; duplicates and out-of-order messages are ignored. No reducer, no event log, no partial merge.
- **`pending`** disables the controls from the moment a Command is sent until the next Snapshot or error. One Command in flight per tab; that is ADR-0009 in code.
- **Commands** are stamped with `snapshot.version`. The UI stays honest, and the server check is the actual guarantee.
- **`closeReason`** records a fatal handshake rejection (`token_revoked`, `unknown_room`, `room_full`, `game_in_progress`) so the edge screen can explain it; a normal close leaves it null and the socket retries. Both files read the codes from `CLOSE_CODES` in `@kot/protocol`.

Everything displayed derives from `snapshot`: `you.isYourTurn`, `you.canAnswerDecision`, `game.phase`, `game.shop`, `game.decisions`, and `you.private`. The browser computes no damage, VP, legal move, or dice.

Local-only state, never sent:

- dice selected to keep — indexes into `game.dice`, cleared when `gameNumber`, `turn.number`, `turn.seat`, or `rollsUsed` changes (never keyed on the faces, so an identical reroll still resets);
- the countdown ticker, derived from a Decision's `deadline` and the `serverTime` offset;
- toasts, hover, and open panels.

That selection is why `roll` takes `reroll: number[]`: the browser sends the indexes it wants to throw, so the server needs no “kept” state.

### Reconnect and multiple tabs

Socket close shows the disconnected overlay; on reopen the server sends a full Snapshot and the store replaces it. Nothing replays.

The token is a Room-scoped cookie, so two tabs in one Room are the same Operator. Each tab has its own store and receives every Snapshot. A Command from one makes the other’s next Command stale — which is the correct outcome, not a bug.

## Flows

**Roll.** Click → `{ type: "roll", reroll: [], expectedVersion: 12 }`, `pending = true`. Server applies, `version = 13`, broadcasts. Both tabs replace the Snapshot, re-render, clear `pending`. A duplicate Roll still carrying 12 gets `stale_version` plus Snapshot 13; no second throw.

**Decision timeout.** The server timer re-checks the Decision, applies its default (`stay` for a Yield, `pass` for a v2.1 pause), bumps the version, and broadcasts. The browser has no special case; it renders the Snapshot.

**Abandon.** Close → `connected = false`, version++, 60 s timer. Reconnect → cancel, `connected = true`, full Snapshot. Timeout → remove, eliminate, pass Host, version++, broadcast.

**Crown.** Last standing or 20 VP at end of turn → `lastResult` set, `game` dropped, Room back to `lobby`, version++. The result screen renders from `lastResult`; the next `startGame` clears it and builds a fresh Game.

## Module map

Server: `hub.ts` (Room map, tokens, sockets, the apply-and-broadcast path), `rooms.ts` (Room and Seat record helpers), `commands.ts` (`applyCommand` and authorization), `policy.ts` (timers and deadlines), `snapshot.ts` (projection and redaction), `ws.ts` (socket lifecycle), `http.ts` (join and static).

Browser: `store.ts` (the external store), `socket.ts` (connect, backoff, message routing), `App.tsx` (lobby/table switch), `Table.tsx` (render only).

## Why

The server is the only writer, so two clients cannot disagree; hidden information never leaves the process; refresh and reconnect are one message; and the engine is reproducible because RNG and clock are injected. The price is one round trip per action and a full Snapshot each time — accepted in ADR-0009 and ADR-0019, and trivial at four players.
