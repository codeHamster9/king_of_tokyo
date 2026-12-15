# Decisions are generic, concurrent, and pause resolution

v1 has one Prompt — Yield — and one atomic batch resolve (ADR-0012). v2 breaks both assumptions. With 5–6 players a single Attack can wound both City and Bay, so two defenders must decide independently. v2.1 cards ask for targets, optional payments, die changes, and card discards, and some react during another Monster's turn.

Every such pause is one generic **Decision**: `id`, `seat`, `kind`, `deadline`, a typed payload, and the responses it allows. An Operator answers with one Command. Several Decisions may be pending at once.

Simultaneous Yields resolve as a **set**, never an order: both defenders leave → the attacker enters City; one leaves → the attacker takes that vacated place. A reaction inserts a pause after its triggering effect and before the batch continues; ADR-0012's fixed order and "entry is last" rule still hold between pauses.

Optional reactions get a 15-second deadline and default to pass; mandatory decisions keep the 30-second Yield clock. Every Decision carries an absolute deadline, and a hidden tab does not pause it.

The public Game stays identical for every recipient. Hidden card knowledge lives in `you.private`, still inside the one per-Operator block, so ADR-0019's personalization rule holds.

Extends ADR-0012.
