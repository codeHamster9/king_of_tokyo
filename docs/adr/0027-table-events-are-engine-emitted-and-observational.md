# Table events are engine-emitted, beat-level, and observational

v2.1's Snapshot is full state (ADR-0019). A client can diff two Snapshots, but
a diff loses causation: a Power card that deals 2 damage looks like a Smash,
and nothing says why a Monster entered Tokyo. v3 animates the table, so it
needs causation.

The engine emits a beat-level `TableEvent` list from the same `step()` that
produces the next Game. Events are **observational**: rules never read them and
they never change legality, scoring, or RNG. They are a separate type from the
rules' `TriggerEvent`; the two vocabularies answer different questions and may
evolve independently.

The union is beat-level, not a full audit log: `turnStarted`, `rolled`,
`resolved` (with a summary of Wounds, heals, Victory Points, Energy, Tokyo
moves, eliminations, revivals, tokens, extra Turns), `decisionOpened`,
`decisionAnswered`, `bought`, `swept`, `activated`, `turnEnded`, `crowned`, and
the private `peeked`. Card and trigger effects roll up into the summary of the
beat they occur in; per-card events are deferred to a later release.

Events follow ADR-0019's personalization rule. Public events travel in the
Snapshot's top-level `events` block (identical for every recipient); private
events, such as the card ids a Monster peeked, travel in `you.private.events`.
They do not live inside `game` because the crown destroys the Game
(`room.game = null`) and sets `lastResult`, yet the `crowned` event must still
reach the Result screen. Deck order never appears in an event. Each event has
a monotonic `seq` within the Game; a Snapshot carries the events of the step
that produced it, in order, in a bounded window. A client animates only events
with `seq` greater than the last one it saw; a fresh or reconnecting client
seeds its cursor and skips animation. The ticker keeps its own bounded window.

The wire bumps to protocol v3 (`PROTOCOL_VERSION = 3`): a clean break with no
dual-version runtime, matching v2's convention. `expectedVersion` and
`stale_version` are unchanged.

Consequences:

- Engine `step` returns the next Game together with the events; the server
  projects them into the Snapshot. Tests pin that emitting events does not
  change the Game and that hidden information never enters a public event.
- A Snapshot that opens a Decision still renders its modal immediately;
  replayed beats never delay a clock (see `docs/v3-screens.md`).
- Extends ADR-0019 and keeps ADR-0009: animation is a reveal of the server's
  dice, never a local roll. It is independent of ADR-0026's trigger order.
