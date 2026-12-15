# v2 screens and control flow

This is the six-Seat v2 spec: six lobby Seats, the City/Bay Tokyo region at 5–6
players, the generic decision queue, private peeks, tokens, and activated-card
controls. The shipped v1 spec stays in `docs/v1-screens.md` for the baseline.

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
- Six Seat cards in fixed seat order: Monster name and art, or “Empty”, plus `Ready` and `Host` markers and a connected dot.
- Your own card: **Claim** (Monster picker), **Release** (if claimed), **Ready** / **Not ready**.
- Host card actions on other Seats: **Kick**, lobby only.
- If `lastResult` is set, a **View last result** link to `/r/:code/result`; it disappears when the next `startGame` clears the result.
- **Start Game** on the Host’s bar, disabled until 2–6 Seats are occupied, all claimed, and all Ready. The disabled reason is shown as text, not a tooltip.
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
- **Sides** — one Monster board per Seat: Life (current/max), Victory Points, Energy, Keep cards, Tokyo placement, and an Eliminated state. The acting Seat is highlighted; the Tokyo holder is marked CITY. Your own board is anchored, and one Tokyo region holds a labelled City slot and, at 5–6 players only, a labelled Bay slot.
- **Action bar** — only the controls legal for this Operator in this phase are enabled; everything else is either hidden or disabled with a reason. One Command in flight (`pending`) disables the bar.

### Activated Keeps

The owner's board shows an **Activated cards** panel for Keep cards with an
activated ability, only on that Operator's own Turn and only when the card's
timing allows the current phase (`buying` cards appear in the buy step, `anyTime`
cards on either step). Each control collects the shape the card needs:

- **Target** — Healing Ray, Parasitic Tentacles.
- **Die** — Herd Culler; Plot Twist and Stretchy also choose the new face.
- **Amount** — Healing Ray asks for the Life to heal; the target cannot refuse
  and pays 2 Energy per Life (or what it has), with no overheal.
- **Buy** — Made in a Lab may peek and optionally buy the peeked card.
- **Keep** — Parasitic Tentacles picks another Monster's Keep and pays its cost.

No control is offered when it is not your Turn or the card is not in your Keeps;
the server re-checks ownership, timing, and Energy. A successful activation is
one `activate` Command and one Snapshot, exactly like every other action.

### Yield decision

Decisions are one generic queue, not one field. The server may send several pending Decisions (a 5–6 player Attack can issue a City Yield and a Bay Yield at once):

- The client shows **one modal at a time**, for the earliest `decision.deadline`, and only to that Decision's Seat. A pending-count badge shows how many of your Decisions are waiting.
- Every other Decision is a non-blocking banner with the same countdown; banners have no buttons.
- A Yield modal shows the Attack, the Wounds taken, the Life remaining, and whether City or Bay is defended. A defender holding Jets also sees the conditional copy: leaving waives the deferred Wound, staying takes it.
- **Stay** and **Leave** buttons come from `decision.responses`; **Leave** names the consequence (“you leave Tokyo City; the attacker enters”).
- Countdown in whole seconds from `decision.deadline`, using the `serverTime` offset; at zero the modal closes on the next Snapshot (the server has already applied the default).
- The modal cannot be dismissed by clicking outside or pressing Escape; answering is a real choice with a timeout.
- Optional reactions default to **Pass** server-side; the client renders the response list it is given, never a local default. Besides Yield, the queue carries v2.1 reaction choices, Mimic offers, and extra-turn offers, each with its own modal body.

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
| `awaitingYield` | earliest pending Decision’s Stay / Leave (modal) | other Decisions as countdown banners |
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
