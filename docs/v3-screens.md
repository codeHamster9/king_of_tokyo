# v3 screens, arena, and beats

v3 restyles the merged v2.1 screens for desktop. Routes, redirects, Commands,
the control matrix, decision semantics and edge-screen behaviour do not change:
`docs/v2-screens.md` remains canonical for control flow. This document
specifies the desktop floor, the table + mat composition, the beat model,
audio, result composition and the tokens-only screens. Presentation terms are
defined in `docs/v3-plan.md`.

## Desktop floor

- Supported viewport: **1440×900 minimum**. Design target **1920×1080**; the
  Arena scales and gets more air at 1920 (content max-width 1760 px, centred).
- Below 1440 px wide or 900 px tall the app renders a token-styled notice
  ("King of Tokyo's table needs a window at least 1440×900. Widen your
  window.") instead of a broken table. No horizontal scrolling table, no
  compact fallback.
- No phone, tablet or touch-specific layout. Existing responsive rules are
  removed; the phone layout and its tests are dropped (ADR-0028).
- Keyboard operation, visible focus and reduced motion remain required at the
  desktop floor.

## Table composition: table + mat

At 1440×900 the table is one screen in five layers, with overlays above them:

1. **Top bar** (56 px):
   - Room code, Turn number and acting Monster, phase label, dice penalty if
     any, pending-decision badge, connection dot.
   - Latest ticker line (single line, ellipsis) and the ticker drawer button.
   - Mute toggle and reduced-motion toggle, persisted in `localStorage`.
   - Decision banners for other Seats' Decisions sit directly under the top
     bar.
2. **Arena** (upper ~55–60% of the content area):
   - **Tokyo board** at the centre with a labelled **City** slot and, at 5–6
     living Monsters only, a labelled **Bay** slot. Empty slots read "Empty".
   - A Monster in Tokyo places its standee in its City or Bay slot. Monsters
     Outside sit on ring anchors around the board.
   - **Ring anchors** are fixed per Seat, clockwise by Seat, rotated for each
     viewer so your Seat is at 6 o'clock nearest your mat. At 2 players: you
     at 6, opponent at 12. At 6: evenly around.
   - Each **standee** shows portrait, Monster name, Seat number, Life
     current/max, Victory Points, Energy, token counters (Poison, Shrink,
     Smoke), and badges for Acting, You, Shielded, Extra Turn, Eliminated and
     place. Opponent keeps and mimic live in an on-click tray; your own full
     board is in the Mat.
   - Eliminated standees stay at their anchor (or leave their Tokyo slot),
     dimmed and marked Eliminated; the acting Monster's standee is
     highlighted.
   - The Arena is where beats play (stands, lunge, impact, standee movement to
     and from Tokyo slots).
3. **Mat** (bottom dock, ~30–34% of the content area):
   - **Own board**: portrait, name, Seat, Life, Victory Points, Energy,
     tokens, mimic, shield/extra-turn/dice-penalty markers, Eliminated, Keep
     cards and the **Activate** panel for activated Keeps (same rules and
     controls as v2.1).
   - **Dice tray**: empty slots before the first throw; one die per die in
     `game.dice` (up to 8); local kept toggle; roll counter `throw n of m`.
   - **Action bar**: the legal controls for this Operator and phase
     (Roll; Reroll/Commit; Sweep/End Turn; waiting copy). Buy buttons live on
     the Shop cards.
4. **Shop rail** (right, ~300 px):
   - Three Shop card slots, always visible: frame, name, icon, live cost from
     `game.shopCosts`, Keep/Discard type, Buy button (`Buy slot N`); sold-out
     slots read "Sold out".
   - Deck and discard counts; never the deck order.
5. **Overlays**:
   - **Decision modal**: one at a time, earliest deadline first, only for that
     Decision's Seat; pending-count badge; countdown from `decision.deadline`
     using `serverTime`; not dismissible by outside click or Escape; renders
     immediately and is never delayed by a beat.
   - **Decision banners** for other Seats' pending Decisions, no buttons.
   - **Keeps/mimic tray** popover from an opponent standee.
   - **Private peek drawer**: opened from a peek chip when
     `you.private.peekedCardIds` is non-empty; only you see it.
   - **Ticker drawer**: last ~30 public events; see below.
   - **Below-1440 notice**, connecting/disconnected and edge notices.

Monster portraits are content art (ADR-0029) and replace the placeholder SVGs
wherever Monster art already renders, including lobby seat cards.

## Table events and delivery

v3.1 adds `TableEvent`s to the Snapshot (ADR-0027). They are beat-level, not a
per-card audit log.

Public events in top-level `snapshot.events` (identical for every recipient):

- `turnStarted` — Seat, Turn number, extra-Turn and dice-penalty markers.
- `rolled` — Seat, dice, throws used, rerolled indexes.
- `resolved` — Seat, dice, and a summary of the commit: Wounds per target
  (Seat, amount, Life before/after), heals, Victory Points, Energy, Tokyo
  entries and leaves, eliminations, revivals, token changes, extra Turns, and
  a 20-VP crown.
- `decisionOpened` — Decision id, kind, Seat.
- `decisionAnswered` — Decision id, kind, Seat, response, and the summary of
  applied effects.
- `bought` — Seat, slot, card id, cost, Energy after.
- `swept` — Seat and the new Shop.
- `activated` — Seat, card id, summary of applied effects.
- `turnEnded` — Seat.
- `crowned` — winner Seat (or `null` for a draw) and reason.

Private events in `you.private.events` (only that viewer):

- `peeked` — the card ids revealed to that viewer.

Each event carries a `seq` monotonic within the Game. The Snapshot carries the
events of the step that produced it, in order, in a bounded window. They sit at
the Snapshot top level because the crown destroys the Game (`game` is null on
the Result screen); the `crowned` event still travels so the Result entrance
can play its T3 beat. A client tracks `lastSeq` per `gameNumber`: on the first
Snapshot for a Game it seeds the ticker from any carried events and sets the
cursor **without animating**; on later Snapshots it animates events with
`seq > lastSeq` in order. A stale Snapshot is already discarded by the version
rules. Events never contain deck order or another Operator's private peek.

## Beats and tiers

A beat is a presentation unit driven by one or more TableEvents.

| Tier | Duration | Covers |
|---|---|---|
| **T0** | ~250 ms | `turnStarted`, `turnEnded`, `rolled`, `bought`, `swept`, routine `activated`, `decisionOpened` chrome. Never blocks. |
| **T1** | ~1.2 s | `resolved` with no Wounds, Tokyo move, elimination, revival or token change; `peeked`; `activated` with a summary. |
| **T2** | ~2 s | `resolved` with Wounds, Tokyo entry/leave, elimination, revival or token change; `decisionAnswered` applying Wounds or Tokyo moves. |
| **T3** | 3–5 s | 20 Victory Points, crown, last rival eliminated. Skippable. |

Rules of play:

- **Escalation.** A beat with mixed effects takes the highest tier present. A
  T2 that also crowns plays T2, then the crown plays as the Result entrance.
- **Decision clock cap.** If the Snapshot opens a Decision, the modal and its
  countdown render immediately; any concurrent beat is capped at 1.5 s and
  plays under the modal. Animation never delays a clock.
- **Fast-forward.** A new Snapshot while beats are queued drops pending beats
  and snaps all state to the new Snapshot; the running beat cuts to its end.
  Overlay effects may finish. The ticker still records every event.
- **Skip.** T3 is skippable by clicking the Arena or pressing Escape; T2 may
  also be skipped the same way. Skipping is local to that client.
- **Blocking.** T0 never blocks. T1/T2 make only the acting Operator's action
  bar inert for the duration; other Operators stay live. T3 blocks only the
  Result entrance.
- **Reveal, not simulation.** Dice tumble after the Snapshot arrives and land
  on the faces already in it; no local roll (ADR-0009). Stat counters may
  tween but always end at the Snapshot value and snap on fast-forward.
- **Reduced motion.** With `prefers-reduced-motion: reduce` or the in-app
  toggle, T0 is instant, T1/T2 become overlays/fades with no travel, and T3
  becomes a static reveal; no camera, shake or confetti. The ticker and SFX
  are unaffected (SFX keeps its own mute).

Representative beats:

- `rolled` — CSS 3D dice tumble and settle on the Snapshot faces (T0).
- `resolved`, no Wounds — dice lock, set/Energy/Heart chips pop, stat deltas
  tick (T1).
- `resolved`, Wounds — the attacker's standee lunges, impact burst and damage
  numbers, Life bars tick, a leaving standee returns to its ring anchor or an
  entering standee moves to the City/Bay slot, an eliminated Monster dims (T2).
- `bought` — card slides from the Shop rail to the Mat; Energy chips spend
  (T0).
- `swept` — Shop cards slide out and new ones slide in (T0).
- `decisionOpened` — modal/banner appears with its countdown at once; the
  addressed Seat gets a prompt cue (T0).
- `decisionAnswered` — the Yield or choice result applies; leaving Tokyo
  moves the standee out and the attacker enters (T1/T2).
- `crowned` — the Result screen's entrance: crown, confetti, winner portrait
  reveal (T3).

## Event ticker

- One line in the top bar shows the latest public event; the drawer shows the
  last ~30, cleared on a new Game.
- Lines are derived from public TableEvents using content names: for example
  "Alienoid smashed Tokyo City for 2", "The King bought Armor Plating",
  "Cyber Bunny left Tokyo City", "Giga Zaur reached 20 Victory Points".
- Private peek events do not enter the public ticker.
- The ticker is a catch-up aid, not the source of truth; state is always on
  the table and in the Mat and Arena.

## Audio

- **Palette**: hybrid — foley base (wooden dice clatter, card slide, chip
  clink, heavy thud) with comic accents (impact burst, whoosh, fanfare) for
  combat and highlights.
- **Mix rule**: sound plays only for your own actions and public highlights.
  Public highlights are eliminations, Tokyo entry or leave, 20 Victory Points
  and the crown, plus a prompt cue for the Seat a Decision addresses. Other
  Operators' routine rolls, buys and attacks are silent, so six players do not
  become a wall of noise.
- **Policy**: audio starts after the first user gesture; the mute toggle is in
  the top bar and persisted; default is on after that gesture; no music.
- Cue assets follow the same provenance rule as art (original or licensed).

## Result

The Result route and rules are unchanged from `docs/v2-screens.md`; it renders
from `room.lastResult` plus the one-shot `crowned` event for its entrance, and
sends no Commands.

- **Entrance**: the T3 crown beat reads the `crowned` event from
  `snapshot.events` and plays as the screen's one-shot intro (skippable;
  reduced motion shows it statically). Confetti uses canvas; DOM particles
  stay under the global cap.
- **Winner panel**: large portrait, Monster name, "Winner" (or "No winner" on
  an all-dead draw), final Victory Points and Life.
- **Standings**: every Seat in finishing order with portrait, Monster name,
  Seat, Victory Points, Life and Eliminated.
- **Back to lobby** link to `/r/:code/lobby`; the Room is already in the
  lobby.

## Tokens-only screens

Landing, Lobby and Edge screens receive the v3 design tokens — palette, type,
buttons, inputs, badges, focus rings, spacing and radii — and no arena, board,
frame art, beats or SFX.

- **Landing**: Create Room and Join use the token styling; no new art.
- **Lobby**: six Seat cards keep their exact controls; Monster portraits
  replace the placeholder art where Monster art already renders. No arena
  layout, no motion, no SFX.
- **Edge**: Connecting, Disconnected, Room gone, Kicked, Room full / already
  playing, stale-version behaviour, and the below-1440 notice keep their
  existing copy and behaviour in token styling.

## Rules the UI never breaks

- It never applies a Command locally, never advances the phase, and never
  computes damage, Victory Points, or legal moves. Everything comes from the
  Snapshot.
- Kept-dice selection is the only game-looking local state: indexes into
  `game.dice`, cleared when Game, Turn or throw count changes.
- Buttons are disabled by `you` and game state, never by a local guess. A
  running T1/T2 beat may make only the acting Operator's action bar briefly
  inert; it never disables another Operator and never delays a Decision modal.
- Animation is a reveal, never authority. State is applied immediately; a
  beat never holds a Decision modal or countdown, never blocks other
  Operators, and fast-forwards when a new Snapshot arrives.
- Events never change rules and never leak hidden information; public events
  are identical for every recipient and private events stay in
  `you.private.events`.
- Below 1440×900 the app shows the notice, not a broken table.
