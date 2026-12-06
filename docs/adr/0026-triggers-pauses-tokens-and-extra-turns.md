# Trigger resolution order, pauses, tokens, and extra turns

Extends ADR-0012 and ADR-0023; implements ADR-0024's typed triggers. IDA-32 introduced the v2.1 engine. The server still owns deadlines (ADR-0023): the engine only records a default for every pause.

## Fixed order

One committed roll resolves in this order, and each step may pause:

1. **Numbered sets, Energy, Hearts** — the v2.0 batch. A Heart heals only Outside Tokyo; in Tokyo it removes a Poison then a Shrink counter.
2. **`energyGain`** — one event per gain, not per cube. Friend of Children's own Energy never re-triggers.
3. **`rollPattern`** — the roller's Keeps in acquisition order, before the Attack (Gourmet, Poison Quills, Complete Destruction, Omnivore, Freeze Time).
4. **The Attack and its damage** — each target loses Life, firing `damaged` and `death` as it does.
5. **`attack`** — the roller's Keeps, after damage, so Poison Spit and Shrink Ray see the Monsters actually wounded.
6. **Yield** — the existing City/Bay decision batch, then Tokyo entry last (ADR-0012, ADR-0025).
7. **`buying`** — normal Shop actions; `reveal` fires when a slot is refilled.

A Turn's edges:

- **`startOfTurn`** fires when the Turn opens, after the Battery payout and Tokyo VP (or the Duel Energy reward).
- **`endOfTurn`** fires when the operator ends the Turn, after Poison ticks and before the 20-VP check and the next Turn.
- **`otherRoll`** fires when another Monster commits, before that roll resolves (Psychic Probe).
- **`death`** fires when a Monster reaches 0 Life, before it is eliminated or revived.
- **`yield`** fires when a defender leaves Tokyo (Burrowing).

## Listener order

- `death` and `reveal` are heard by every living Monster, clockwise from the event's source.
- `otherRoll` is heard by every living Monster except the roller.
- `attack`, `buy`, `damaged`, `endOfTurn`, `energyGain`, `rollPattern`, `startOfTurn`, and `yield` are heard only by the Monster that caused the event.
- Within one Monster, Keeps resolve in acquisition order, then a Mimic copy.
- Simultaneous listeners start with the event's source (the attacker, the dying Monster, the active Seat) and continue clockwise.

No operator chooses this order.

## Pauses and defaults

Every pause is a generic object: `id`, `seat`, `kind`, `payload`, `responses`, and `default`. The engine keeps Yields in `GameState.decisions` for the v2.0 wire; v2.1 pauses live in `GameState.pendingDecisions` until IDA-34 folds them into the wire union. Both reuse the `awaitingYield` phase, with `prompt` null when only v2.1 pauses are pending.

Kinds are `yield`, `choice`, `mimic`, and `extraTurn` (a `reaction` kind is reserved for a future effect-less reaction). An optional pause answers `pass` by default; a choice only applies on `accept` with a valid target. The engine resumes the interrupted work from `GameState.resume`, a data continuation (`resolveRoll`, `awaitingRoll`, `buying`, `advanceTurn`). A pause always writes a continuation, so unanswered optional pauses cannot deadlock a Game once the server applies `defaultResponse`.

`answerDecision` carries the generic `response` plus an optional `answer` (`seat`, `dieIndex`, `face`, `cardIds`, `amount`, `cardId`, `buy`). The server's v2.0 wire still sends only `stay`/`leave`.

## Tokens

`MonsterState.tokens` holds Poison, Shrink, and Smoke counters; the public Game exposes it, and the v2.0 snapshot redacts it until IDA-35.

- **Poison** — one Life at the end of the poisoned Monster's own turn. Damage, not an Attack.
- **Shrink** — one fewer die per counter, floor 1, applied dynamically by `diceCount`.
- **Smoke** — three charges from Smoke Cloud. A reroll past the throw limit spends one automatically; the Keep is discarded at zero. Hearts in Tokyo remove Poison first, then Shrink; Outside they heal instead.

## Extra turns, revival, and specials

- **Frenzy** queues an extra turn for the buyer. **Freeze Time** asks first and queues an extra turn with one more die of penalty than the turn it came from. The extra turn still pays start-of-turn Tokyo VP and fires start/end triggers. End-of-turn effects fire for every turn, extra turns included.
- **It Has a Child** revives at 10 Life after the `death` event, discards every Keep (the card included), loses all VP, keeps Energy, and returns Outside. Other Monsters' Eater of the Dead still score.
- **Mimic** copies another Monster's Keep; the copy ends if the source leaves play. The initial copy and the 1-Energy start-of-turn move are `mimic` pauses. Only other Monsters' Keeps are offered.
- **Parasitic Tentacles** is activated: pay the Keep's printed cost to its owner and transfer it; the purchase triggers `buy`.

## Documented readings

- Camouflage rolls after Armor Plating and its Hearts prevent Life before the loss; `damaged` listeners then see the Life actually lost.
- `anyTime` activations are legal on the owner's own Turn only. Cross-turn reaction windows are IDA-34's work; the state they need (Shields, pending pauses) already exists.
- Psychic Probe's first clause resolves; a Heart on the die it rerolls discards
  the card (`rerollOtherDie.discardOn`).
- A Mimic copy of a discard-on-use Keep can be activated. The Mimic card itself
  is discarded, because the copy is a duplicate "as if it had just been bought".
- A forced Bay-to-City move is not an Attack and fires no `yield` or `attack` trigger (ADR-0025).
