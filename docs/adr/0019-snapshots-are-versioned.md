# Snapshots are full, versioned, and personalized

Every accepted Command and every clock event increments one Room-wide version and broadcasts a full Snapshot to each connected Operator. A Command carries the version its sender last saw; a mismatch is rejected with `stale_version` and the current Snapshot, so a double-click or a retry cannot apply twice. Snapshots are personalized only in `you` — Seat, Host, turn, prompt — while the deck order never leaves the server, only its count. No deltas and no client-side event log: waiting for the Snapshot (ADR-0009) is the whole sync model.

ADR-0023 adds `you.private` for hidden card knowledge; it is still inside `you`, so the personalization rule is unchanged.
