# King of Tokyo — v2 plan

Status: **frozen** 2026-12-06. Implementation tracked in the Linear project
**King of Tokyo — v2** (`P-IDA-3`), milestones `v2.0` and `v2.1`.
v1 remains the shipped baseline on `v1-online`; v2 is a separate effort.
The v1 screen/control spec stays in `docs/v1-screens.md`; the six-Seat v2 spec
(decision queue, Bay, peeks, tokens, activated cards) is `docs/v2-screens.md`.

## Goal

Complete the **base game** using the 2023 2nd-edition rules and card text:

- 2–6 players, Tokyo City and Tokyo Bay.
- All 66 base Power cards (64 names; Evacuation Orders and Extra Head doubled).
- Every base rule and edge case implemented and scenario-tested.

## Non-goals

Accounts/login, friends or matchmaking, a public Room browser, chat, spectators,
async/turn-by-email, native apps, horizontal scaling, expansions, and durable
persistence. v2 stays one in-memory process; a restart still drops every Room.

## Releases

### v2.0 — Tokyo and the table

- 2–6 players; Room grows to six Seats; Bay exists only at 5–6 players.
- Bay closure when 4 or fewer players remain, immediately even off-turn.
- Clean protocol break to v2 (no dual-version support).
- Six-Seat lobby and table UI, including City/Bay placement.
- Every card resolvable inside the existing pause points: immediate Discard
  effects and purely static Keep modifiers.
- Deck never reshuffles; the Shop shrinks (carried from v1).

### v2.1 — Triggers and reactions

- Trigger/reaction engine: on attack, damage, energy gain, buy, death, end of
  turn, and roll patterns.
- Cross-turn decisions, reaction windows, target/card/payment choices.
- Persistent tokens (Poison, Shrink, Smoke), card theft/copy, extra turns,
  hidden deck peeks, and revival (It Has a Child).
- Supersedes v1's "cards are static or on-buy" decision (ADR-0017) and extends
  the single-batch resolve model (ADR-0012).

Definition of done: every base card and every 2–6 player/Bay rule has a
scenario test, plus a multi-player Bay e2e. A documented card subset is not v2.

## Locked decisions

| # | Decision |
|---|---|
| 1 | v2 completes the base game as the primary goal. |
| 2 | Clean protocol break; protocol v2; no v1 client compatibility. |
| 3 | Stay single-process and in-memory; no accounts or durable Rooms. |
| 4 | Non-goals as listed above. |
| 5 | One ticket graph, two releases (v2.0 and v2.1). |
| 6 | Strict definition of done: all cards and player counts, not a subset. |
| 7 | Two-player Tokyo rewards stay the official variant: +1 Energy on entry and +1 Energy at the start of a turn in Tokyo. Code fix tracked as `IDA-24`. |
| 8 | Milestone boundary is the pause-point split: v2.0 fits today's resolve/buy pauses; v2.1 adds new pauses, reactions, tokens, hidden information, extra turns, transfer, or revival. |
| 9 | Exactly two Monsters automatically uses the two-player variant; no Room option. |
| 10 | A forced Bay→City move when Bay closes scores **no** entry VP (house ruling; document it). |
| 11 | Both Tokyo Yield decisions resolve independently and as a set: both leave → attacker enters City; one leaves → attacker takes that vacated place. No ordering. |
| 12 | Deck exhaustion keeps v1's rule: never reshuffle, Shop shrinks. |
| 13 | 2023 2nd-edition rules and card text are canonical. Keep existing v1 card ids/names; use 2nd-edition names for new cards and apply 2nd-edition errata to v1 cards. |
| 14 | Wire decisions use one generic `Decision` union and one `answerDecision` Command; several decisions may be pending at once, including City and Bay Yields. |
| 15 | Hidden information lives in `you.private`; `game` stays identical for every recipient. |
| 16 | Optional reactions get a 15 s clock and default to pass; mandatory choices keep the 30 s Yield clock. Both are per-class deployment constants. |
| 17 | Triggers are typed data in the engine contract (`on`, optional condition, ordered effects); a few unique cards use named special primitives validated at load. No card code or scripting language in content. |
| 18 | Six-Seat table is a responsive grid with an anchored own board and one Tokyo region holding City and Bay; Bay is hidden at 2–4 players. |
| 19 | Decisions show one modal at a time, earliest deadline first, with a pending-count badge; public decisions are banners; optional reactions default to Pass. |
| 20 | Release gates: a scenario test per card, trigger/property invariants, fake-timer tests per decision class, and a five-browser Bay e2e; coverage is reported, not gated. |
| 21 | Ambiguous base rules follow ADR-0025: Bay closure scores no VP, both Yields resolve as a set, Death from Above enters City first, Underdog ties all gain, Healing Ray is healer-controlled. |

## Facts

From the base-game fact sheet (`/tmp/opencode/kot-v2-research.md`, not committed):

- 66 cards / 64 names; 18 Discard cards / 17 names, 48 Keep cards / 47 names.
- v1's 22 cards are a strict subset; v2 adds 44 cards.
- Bay is a 5–6 player rule; v1 already models `Place`.
- 44 missing cards need machinery v1 excluded: triggers, reactions, prompts,
  tokens, hidden information, transfer/copy, extra turns, revival.

## Integration strategy

v2 is built on a `v2` integration branch. Until the server adopts v2, the
protocol and engine packages expose v2 next to v1 so every ticket keeps the
four gates green. The server/web tickets remove the v1 path in the same change
that adopts v2. No runtime dual-version support ships.

## ADRs

- **ADR-0022** — v2 ships the complete base deck; supersedes ADR-0018.
- **ADR-0023** — decisions are generic, concurrent, and pause resolution; extends ADR-0012 and keeps ADR-0019's `you`-only personalization.
- **ADR-0024** — trigger effects are typed data; supersedes ADR-0017.
- **ADR-0025** — documented readings for ambiguous base rules.
- **ADR-0026** — trigger order, pauses, tokens, and extra turns.

No open design questions.

## Tickets

**v2.0 — Tokyo and the table**

- `IDA-25` Protocol v2 — six seats, generic decisions, private block
- `IDA-26` Engine — 2–6 players and Tokyo Bay
- `IDA-27` Content — complete base deck data and validation
- `IDA-28` Engine — card resolution for the pause-point deck
- `IDA-29` Server — six-seat Rooms and Decision clocks
- `IDA-30` Web — six-seat lobby and table with City and Bay
- `IDA-31` Release gate — five-browser Bay flow

**v2.1 — Triggers and reactions**

- `IDA-32` Engine — trigger and reaction engine
- `IDA-33` Content — trigger cards, tokens, and specials
- `IDA-34` Server — private peeks and reaction clocks
- `IDA-35` Web — reaction UX, private peeks, and tokens
- `IDA-36` Release gate — full card matrix and six-player e2e

`IDA-24` (Duel start-of-turn reward) is the only v1 prerequisite; it blocks `IDA-26`.
