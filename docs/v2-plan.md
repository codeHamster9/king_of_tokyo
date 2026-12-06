# King of Tokyo — v2 plan

Status: scope locked 2026-12-06. Protocol, UI, and content design still open.
v1 remains the shipped baseline on `v1-online`; v2 is a separate effort.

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

## Facts

From the base-game fact sheet (`/tmp/opencode/kot-v2-research.md`, not committed):

- 66 cards / 64 names; 18 Discard cards / 17 names, 48 Keep cards / 47 names.
- v1's 22 cards are a strict subset; v2 adds 44 cards.
- Bay is a 5–6 player rule; v1 already models `Place`.
- 44 missing cards need machinery v1 excluded: triggers, reactions, prompts,
  tokens, hidden information, transfer/copy, extra turns, revival.

## Open questions

- Six-Seat UI and Bay affordances.
- How multiple pending decisions are presented to one Operator.
- Test matrix and e2e scenarios for 5–6 players and both Tokyo places.
- Which ADRs are superseded or amended: 0012 (single batch), 0017 (static cards),
  0018 (supported subset).
- Base-rule uncertainties still to rule on: Death from Above entry VP and which
  Tokyo place it takes, Rooting for the Underdog ties, Healing Ray consent,
  2nd-edition renames beyond the verified three.
