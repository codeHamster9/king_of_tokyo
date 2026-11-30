# Yield waits 30 seconds, Abandon 60

Unanswered Yield defaults to stay after 30 seconds; an Operator disconnected past 60 seconds is Abandoned. Both are deployment-wide constants, not per-Room settings. The server owns the timers and puts an absolute deadline on every active Prompt in the Snapshot; the client only renders the countdown. A hidden tab does not pause a clock. Reconnecting inside the grace cancels the Abandon. ADR-0005 and ADR-0011 fixed the outcomes and deferred these durations.
