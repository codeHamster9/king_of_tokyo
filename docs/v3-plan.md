# King of Tokyo — v3 plan

Status: **frozen** 2026-12-15. Implementation tracked in the Linear project
**King of Tokyo — v3** (milestones `v3.0` and `v3.1`; to be created from this
plan). Built on v2.1, already merged on `v2`. v2 remains the rules baseline;
v3 is a presentation release.

## Goal

Give the merged v2.1 base game a desktop visual overhaul:

- Ink & halftone comic art direction across the table and result screens.
- Hybrid arena: Tokyo City/Bay at the centre, Monster standees around it, the
  Operator's mat docked below.
- Animated beats driven by observational engine table events, with tiered
  pacing and reduced-motion support.
- Hybrid foley/comic sound effects.
- Tokens-only consistency on landing, lobby and edge screens.

Rules do not change. The only engine change is observational table events.

## Non-goals

- Any rules or legality change; events never feed back into rules.
- Phone or tablet layouts; viewports below 1440×900 get a notice.
- Avatars or any per-Operator identity.
- Music.
- A full per-effect event log, replays, or history beyond the ticker.
- Per-card illustrations (66), AI-assisted art production, and comic-arcade
  energy — parked for V4.
- Automated visual/motion regression tests in v3 (follow-up below).

## Releases

### v3.0 — The table

- Design tokens, typography, and the desktop styling baseline.
- Presentation asset pack: six Monster portraits, Tokyo board, table surface,
  result/crown art, card frames, icon set, token icons, six dice faces.
- Hybrid arena with standees and City/Bay; table + mat composition; Shop rail.
- Result screen with crown art; tokens-only pass on landing, lobby, edge.
- Content art vs presentation assets split (ADR-0029).
- Desktop floor 1440×900, target 1920×1080; below-1440 notice; phone layout
  removed.

### v3.1 — Motion and sound

- Beat-level table events from the engine; protocol v3; Snapshot events with
  per-viewer filtering and sequence numbers (ADR-0027).
- `motion`-driven beat queue: tiers T0–T3, fast-forward, skip, reduced motion
  and in-app toggle.
- Event ticker and drawer.
- Hybrid SFX and mute policy.
- Performance pass and release gates.

### Parked for V4

Comic-arcade energy, AI-assisted content production, and illustrated card
faces. Avatars remain unresolved and are not planned.

## Locked decisions

| # | Decision |
|---|---|
| 1 | v3 is a presentation release on top of merged v2.1; rules unchanged; the only engine change is observational table events. |
| 2 | Desktop only: 1440×900 minimum, 1920×1080 target; below 1440 shows a friendly "needs a wider window" state; no phone/tablet layout or tests. |
| 3 | Geometry: hybrid arena — Tokyo centre with City/Bay slots and Monster standees — in a table + mat composition. Supersedes the grid clause of v2 plan decision 18 (ADR-0028). |
| 4 | Full art and motion on table + result (decisions, activation, peeks, tokens, extra turns, shields, dice penalty included); tokens-only on landing, lobby, edge. Monster portraits are content art and replace placeholders wherever Monster art renders. |
| 5 | Avatars are out of scope; deferred. |
| 6 | Experience: tabletop illusion with juice. Comic-arcade energy, AI-assisted art and illustrated card faces are parked for V4. |
| 7 | Art direction: ink & halftone comic. Two self-hosted OFL faces: comic display for headings, Monster names and damage; legible UI face for card text, controls and stats; tabular numerals. |
| 8 | Art volume: six portraits, Tokyo board, table surface, result/crown art, icons, card frames, token icons, dice faces. Card faces are frame + icon + type; no per-card illustrations. |
| 9 | Production: commissioned hero art + hand-authored vector UI. Packs stay swappable; ship original art; distribution remains undecided. |
| 10 | Stack: React 19 + `motion` (`motion/react`) + CSS + View Transitions as progressive enhancement. DOM-first; no game engine. |
| 11 | Table events are beat-level (`TableEvent`, ~12 types), engine-emitted, and separate from rules `TriggerEvent`. Public events live in top-level `snapshot.events`, private in `you.private.events`; monotonic `seq`; bounded per step; fresh clients seed and skip animation; never fed back into rules. (ADR-0027) |
| 12 | Protocol bumps to v3 (`PROTOCOL_VERSION = 3`); clean break, no dual-version runtime. (ADR-0027) |
| 13 | Motion tiers: T0 ~250 ms routine; T1 ~1.2 s no-Wound resolve; T2 ~2 s Wounds/Tokyo/elimination; T3 3–5 s skippable highlights (20 VP, crown, last rival). New Snapshot fast-forwards; 1.5 s cap while a decision clock is live. |
| 14 | Reduced motion: `prefers-reduced-motion` plus a persisted in-app toggle; T1/T2 collapse to overlays, T3 to a static summary. |
| 15 | Catch-up: compact recent-event ticker in the top bar + expandable drawer (~30 events). |
| 16 | Audio: hybrid foley base with comic accents; only your actions and public highlights; on after first gesture; persistent mute; no music. |
| 17 | Assets: `Content pack` keeps content art (Monster portraits, future card art); a presentation asset map owns table/board/frames/icons/dice/tokens. (ADR-0029) |
| 18 | Standees ring Tokyo clockwise by Seat, rotated so your Seat sits at 6 o'clock by your mat; Bay opens beside City at 5–6 living Monsters; opponents show compact chips with keeps/mimic in an on-click tray. |
| 19 | Result: T3 crown beat as entrance, winner portrait/name/VP/Life, standings with portraits and Eliminated, Back to lobby link; no Commands. |
| 20 | Tests: no new visual/motion automation in v3; existing DOM/behaviour tests are updated for the new markup. The screenshot + queue suite is noted as a follow-up. |
| 21 | Performance: 60 fps at 1440×900 on integrated graphics; transform/opacity only; no animated blur/filters; DOM particles capped (~40), canvas for confetti. |

## Presentation language

These are presentation terms owned by this plan and `docs/v3-screens.md`. They
are not rules terms, so `GLOSSARY.md` stays rules-only.

**Arena**:
The shared play surface: the Tokyo board with City and Bay slots and the
Monster standees around it. The Shop rail is its own region beside it.
_Avoid_: board (reserved for a Monster's own board), map

**Standee**:
A Monster's presence in the Arena: portrait, name, and compact stat chips.
Opponents appear only as standees; your own Monster also has the Mat.
_Avoid_: token, avatar, pawn (token is a rules counter)

**Mat**:
The bottom dock holding your own board, keeps, activation controls, dice tray
and action bar.
_Avoid_: dock, HUD, console

**Beat**:
One presentation unit derived from a TableEvent, with a tier and a duration
(for example "dice settle", "smash", "damage", "crown").
_Avoid_: animation (the technique), turn (rules), phase (rules)

**Table event**:
An observational, beat-level record emitted by the engine for presentation.
Distinct from the rules' `TriggerEvent`.
_Avoid_: trigger event, prompt, decision

**Tier**:
The pacing class of a beat: T0 routine, T1 short resolve, T2 dramatic
resolve, T3 highlight.

**Ticker**:
The one-line recent-event readout in the top bar plus its expandable drawer.

## Facts

- v2.1 is merged on branch `v2` (latest merge includes the `IDA-36` release
  gate). `docs/v2-plan.md` stays frozen; `docs/adr/0026` records trigger order,
  pauses, tokens and extra turns.
- `@kot/protocol` exports v2 directly; `PROTOCOL_VERSION = 2`; content pack
  `base-v2`. Snapshots are full and versioned; `game` is identical for every
  recipient and hidden knowledge lives in `you.private` (ADR-0019, v2 plan
  lock 15). The crown destroys the Game (`room.game = null`) and sets
  `room.lastResult`, so `game` is already null on the Result screen; public
  events therefore sit at the Snapshot top level, not inside `game`.
- Current web is React 19 + Vite with no animation dependency and no audio.
  The table is the v2 grid: own board + activate, Tokyo City/Bay region,
  opponent boards, dice + Shop centre, action bar, decision modal/banners,
  private peek, tokens, extra turns, shields, dice penalty and mimic.
  Component sizes: `Table.tsx` 538 lines, `Decisions.tsx` 545,
  `Activate.tsx` 280, `styles.css` 719. No visual regression suite exists.
- Monster art is six 64×64 placeholder SVGs under
  `packages/web/public/monsters/`. There is no board, card, icon, frame or
  dice art.
- Engine `step(game, command, pack, rng): GameState` is pure; `game.ts` is
  3,042 lines; 66 cards. The engine has an internal `TriggerEvent` (11 values)
  for card triggers and transient bookkeeping (`damageDealt`, `eliminations`,
  `yieldLeaves`, `yieldVacated`); none of it is on the wire.
- Clocks: Yield 30 s, optional reactions 15 s; deadlines are server-owned.
- Tests: Vitest, fast-check, Testing Library, Playwright; e2e has smoke and
  release specs.

## ADRs

- **ADR-0027** — table events are engine-emitted, beat-level, and
  observational; protocol v3.
- **ADR-0028** — v3 replaces the responsive grid with a desktop hybrid arena
  and table + mat; supersedes the grid and responsive clauses of v2 plan
  decision 18.
- **ADR-0029** — content art stays in the Content pack; presentation assets
  have their own map.

No open design questions.

## Tickets

Linear project and IDs are minted from this plan.

**v3.0 — The table**

- `v3.0-01` Content art vs presentation assets: asset map, manifest,
  `base-v2` Monster art keys, six Monster portraits, Tokyo board, table
  surface, result/crown art, frames, icon set, token icons, dice faces.
- `v3.0-02` Design tokens and typography: palette, spacing, radii, focus,
  motion tokens, two self-hosted OFL faces, tabular numerals.
- `v3.0-03` Arena and standees: Tokyo City/Bay board, clockwise ring with own
  Seat at 6 o'clock, compact chips, keeps/mimic tray, Bay visibility and
  elimination states.
- `v3.0-04` Table + mat: own board, keeps, activation, dice tray, action bar,
  Shop rail, decision modal/banners, peek drawer, ticker placeholder.
- `v3.0-05` Result screen with crown art; tokens-only pass on landing, lobby
  and edge; below-1440 notice.
- `v3.0-06` Web test updates for the new markup; v3.0 release gate.

**v3.1 — Motion and sound**

- `v3.1-01` Engine table events: beat-level `TableEvent`, emission from the
  step, observational and redaction invariants.
- `v3.1-02` Protocol v3 and Snapshot events: `seq`, bounded window,
  per-viewer filtering, fresh-client seeding, docs/protocol update.
- `v3.1-03` Web beat queue and tiered `motion` beats: T0–T3, fast-forward,
  skip, reduced-motion toggle, 1.5 s decision-clock cap.
- `v3.1-04` Event ticker and drawer.
- `v3.1-05` Hybrid SFX, gesture start, mute toggle and cue policy.
- `v3.1-06` Performance pass (1440×900, transform/opacity, particle caps) and
  v3.1 release gate.

## Follow-ups

- **Visual and motion regression suite**: Playwright screenshots at 1440×900
  with seeded RNG and reduced motion for key states (2p arena, 6p Bay, decision
  modal, tokens, result, tokens-pass lobby); Vitest tests for the event
  queue, tiers and `seq` rules; one fast-forward Playwright test. Deferred from
  v3 by decision 20.
- **V4**: comic-arcade energy, AI-assisted content production, illustrated
  card faces (and reconsider avatars then).
- `docs/stack.md`, `docs/protocol.md` and `docs/testing.md` are updated by the
  implementation tickets that change them.
