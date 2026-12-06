# Screens and control flow

Three literal paths under a Room, sharing one socket and one Snapshot:

- `/r/:code/lobby`
- `/r/:code/table`
- `/r/:code/result`

The path selects the screen; the Snapshot decides whether that path is legal. An illegal path is a `replace` redirect, never a dead screen and never a hidden panel.

| Path | Snapshot | Renders |
|---|---|---|
| `/r/:code` | `phase: "playing"` | replace with `/r/:code/table` |
| `/r/:code` | `phase: "lobby"` | replace with `/r/:code/lobby` |
| `/r/:code/lobby` | `phase: "lobby"` | lobby |
| `/r/:code/lobby` | `phase: "playing"` | replace with `/r/:code/table` |
| `/r/:code/table` | `phase: "playing"` | table |
| `/r/:code/table` | `phase: "lobby"`, `lastResult` set | replace with `/r/:code/result` |
| `/r/:code/table` | `phase: "lobby"`, `lastResult: null` | replace with `/r/:code/lobby` |
| `/r/:code/result` | `phase: "lobby"`, `lastResult` set | result |
| `/r/:code/result` | `phase: "lobby"`, `lastResult: null` | replace with `/r/:code/lobby` |
| `/r/:code/result` | `phase: "playing"` | replace with `/r/:code/table` |

The bare path is the only one that redirects by phase, so it is what the invite link and the copy button use; a joiner never has to know the phase. The three explicit paths are the ones the app links between.

Transitions:

- **Crown.** The table is showing and `room.phase` becomes `lobby` with `lastResult` set; the table path redirects to `/result`. No local flag: the redirect follows from the Snapshot.
- **Back to lobby.** A plain link to `/r/:code/lobby`. The Room is already in the lobby; nothing is sent.
- **New Game starts.** `startGame` clears `lastResult` and sets `game`; `/lobby` and `/result` then redirect to `/table`.
- **Refresh.** Every path re-derives its legal screen from the Snapshot on load. A reload on `/table` after the crown lands on `/result`; a reload on `/lobby` stays in the lobby, where the “View last result” link leads to the standings.

`/` is the landing page: **Create Room** (`POST /rooms`, then redirect to `/r/<code>/lobby`) and **Join** (enter a 6-character code, then redirect to the bare `/r/<code>`, which resolves by phase). A code that does not exist shows “Room not found” on the join screen; it never opens a socket.

## Lobby

- Header: room code, a copyable join link to the bare `/r/:code`, Host badge, connected count.
- Four Seat cards in fixed seat order: Monster name and art, or “Empty”, plus `Ready` and `Host` markers and a connected dot.
- Your own card: **Claim** (Monster picker), **Release** (if claimed), **Ready** / **Not ready**.
- Host card actions on other Seats: **Kick**, lobby only.
- If `lastResult` is set, a **View last result** link to `/r/:code/result`; it disappears when the next `startGame` clears the result.
- **Start Game** on the Host’s bar, disabled until 2–4 Seats are occupied, all claimed, and all Ready. The disabled reason is shown as text, not a tooltip.
- Empty Monsters are greyed in the picker; a claim held by another Seat is not selectable.
- No lobby chat, no spectators, no invite list. The link is the invitation.

## Table

Three regions, all read-only except the action bar:

- **Top bar** — room code, whose Turn and Turn number, phase label, connection dot.
- **Centre** — the dice tray and the Shop.
  - Dice: one tile per die, showing the face. Before the first throw the tray shows six empty slots. After a throw, tapping a die toggles a local keep marker; kept dice are visually distinct. A new `roll` clears the selection.
  - Roll counter: `throw 2 of 3`.
  - Shop: three slots with card name, cost, and Keep/Discard type; empty slots render as “Sold out” when `shop[i] === null`.
  - Deck and discard counts; the deck count only, never the order.
- **Sides** — one Monster board per Seat: Life (current/max), Victory Points, Energy, Keep cards, Tokyo placement, and an Eliminated state. The acting Seat is highlighted; the Tokyo holder is marked CITY.
- **Action bar** — only the controls legal for this Operator in this phase are enabled; everything else is either hidden or disabled with a reason. One Command in flight (`pending`) disables the bar.

### Yield prompt

A modal, not an inline banner, and only for the defender:

- Shows the Attack that caused it, the Wounds taken, and the Life remaining, all from `prompt.attack`, `prompt.wounds`, and the Monster view.
- **Stay** and **Leave** buttons; **Leave** names the consequence (“you leave Tokyo; the attacker enters”).
- Countdown in whole seconds from `prompt.deadline`, using the `serverTime` offset; at zero the modal closes on the next Snapshot (the server has already applied Stay).
- Everyone else sees a non-blocking banner: “<Monster> is deciding whether to leave Tokyo”, with the same countdown. They get no buttons.
- The modal cannot be dismissed by clicking outside or pressing Escape; staying is a real choice with a timeout.

## Result

A standalone screen at `/r/:code/result`, rendered from `room.lastResult` alone. It does not read `game`, which is already null.

- Winner card: Monster, name, final VP and Life.
- Standings table: every Seat in finishing order, with VP, Life, and Eliminated. All-dead draw shows “No winner”.
- `lastResult` is a frozen copy of the final state (seat, monster id, VP, Life, eliminated). It is not recomputed from the lobby, so a Seat that changes Monster later still shows the Monster it actually played.
- **Back to lobby** is a link to `/r/:code/lobby`, not a Command. The Room has been in the lobby since the crown; the link only chooses which screen renders.
- The screen has no controls that mutate the Room. Claim, release, ready, start, and kick live in the lobby.
- The route is refresh-safe and shareable while `lastResult` exists; once `startGame` clears it, the route follows the phase path: `/table` if a Game is running, otherwise `/lobby`.
- A player who missed the crown still reaches it from the lobby’s “View last result” link, which disappears when `lastResult` is cleared.

## Control matrix

| Phase | Active Seat | Other Seats |
|---|---|---|
| lobby | claim / release / ready / start / kick | claim / release / ready |
| `awaitingRoll`, no throw | Roll | nothing |
| `awaitingRoll`, 1–2 throws | select dice, Reroll, Commit | nothing |
| `awaitingRoll`, 3 throws | Commit | nothing |
| `awaitingYield` | Stay / Leave (modal) | countdown banner only |
| `buying` | Buy per affordable slot, Sweep, End Turn | nothing |

Reroll is disabled with no dice selected; Commit is disabled before the first throw. Buy is disabled per slot when Energy is short, the slot is empty, or it is not your Turn; Sweep is disabled below 2 Energy or with an empty Shop; End Turn is always available in `buying`.

## Edge screens

- **Connecting** — spinner over the last Snapshot; no controls.
- **Disconnected** — dimmed screen with “Reconnecting…”, keeping the last Snapshot visible so the table does not blank. The 60-second Abandon countdown is server-side; the client does not guess it.
- **Room gone** — the socket rejects the join; show “This Room has closed” with a link to `/`. No retry loop.
- **Stale version** — silently replace the Snapshot and leave the bar enabled; never auto-retry the Command.
- **Kicked** — the next connect is rejected; show “You were removed from this Room”.
- **Room full / already playing** — rejected at the handshake, with the reason on the join screen.

## Rules the UI never breaks

- It never applies a Command locally, never advances the phase, and never computes damage, VP, or legal moves. Everything comes from the Snapshot.
- Kept-dice selection is the only game-looking local state; it is indexes into `game.dice`, cleared whenever the Game, Turn, or throw count changes (not keyed on the faces).
- Buttons are disabled by `you` and `game.phase`, never by a local guess about the server.
