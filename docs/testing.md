# Test strategy

The engine is the product; the browser is a renderer. Tests are layered so a rules bug fails in `engine` before it can reach the protocol.

## Engine

- **Scenario tests.** Scripted Commands from a seeded game, asserting the Game after each step. Every rule in `GLOSSARY.md` and every ADR gets at least one scenario, including the awkward ones: Hearts in Tokyo, entry last, Armor Plating per instance, VP floor, Extra Head dice count, deck exhaustion, 20 VP only at end of turn, last standing immediate, Duel rewards.
- **Table-driven rule tests** for scoring and Attack targets.
- **Property tests** with fast-check over legal command sequences: `0 ≤ life ≤ maxLife`, `energy ≥ 0`, `vp ≥ 0`, eliminated Monsters never act, card conservation (`deck + shop + discard + keeps = 66`), and determinism from the same seed. A Game may have several pending Decisions at once (City and Bay Yields, or a v2.1 choice alongside a Yield); the old “at most one Prompt” invariant is gone, and the Yield projection is the earliest pending Yield.
- A seeded RNG and a `testing` subpath (small fixture pack, seeded RNG) make every game reproducible; the engine has no clock to fake.

## Content

- Validate the complete `base-v2` pack at load: **66 cards / 64 names — 18 Discard cards (17 names) and 48 Keep cards (47 names)**, with Evacuation Orders and Extra Head doubled; unique ids, known primitives, costs, Keep/Discard, display fields; six unique Monsters.
- A test pins those counts so a card edit cannot silently change the deck, and a second test walks every card through a resolvable trigger, effect, activated ability, token, or named special.

## Server

- Fastify `inject` for HTTP: join, cookie, full Room, mid-Game join.
- A real `ws` client against an ephemeral port for protocol v2: six-Seat join/claim/ready/start, version mismatch, wrong Seat, wrong phase, Host-only, expired Decision.
- Fake timers for every Decision class — the 30 s mandatory Yield defaulting to stay, and the 15 s `choice`, `mimic`, and `extraTurn` defaults to pass — plus the Abandon 60 s, two simultaneous City/Bay Decisions, and cross-Room isolation between a 15 s Choice and a 30 s Yield.
- Activated Keeps through the versioned write path: target + amount (Healing Ray), die (Herd Culler), buy (Made in a Lab), Keep theft (Parasitic Tentacles), and an anyTime payment (Wings); plus the ownership, timing, and Energy denials.
- Reconnect inside grace, Abandon after grace, Host transfer, kick, crown → lobby + `lastResult`.
- **Redaction test:** serialize a Snapshot and assert the deck order, Room tokens, and other Operators' hidden cards are absent; only `deckCount` and public table state (Monster tokens, Shields, extra turns, Mimic copies) are present. Peeks appear only in the owner's `you.private.peekedCardIds`.
- **Broadcast test:** every connected Operator gets a Snapshot; `you` differs by Seat.

## Web

- Testing Library: render a Snapshot; assert dice, Shop, Seats, Decisions, tokens, private peeks, and the activated-card controls; assert buttons disabled by phase and Seat; assert the countdown from `deadline` and `serverTime`.
- No test asserts local dice mutation: the store replaces the Snapshot, nothing else.
- One Playwright flow with two browser contexts: create, join, claim, ready, start, roll, commit, Yield, buy, end turn.
- A second Playwright flow with **five** browser contexts (the v2.0 release gate): create, four joins, five claims, Ready, start; one Attack wounds City and Bay together and both defenders answer their own Yield Decision (one stay, one leave); an elimination drops the table to four and asserts the Bay node is **absent**, with the displaced occupant moved to City or Outside (ADR-0025); crown, result, lobby, rematch with claims kept; deck/token/`you.private` redaction across every WebSocket frame; and a hard refresh of a `/r/:code/table` path. The flow is deterministic from `RNG_SEED=967` and a fixed strategy (outside: commit the first throw; in Tokyo: keep Smashes; first two-Decision batch: City stays, Bay leaves; later Yields stay), waits only on rendered state, and fails after an explicit 300-action cap.
- A third Playwright flow with **six** browser contexts (the v2.1 release gate): the same build on a second server (`RNG_SEED=1803141`, port 3001) plays one deterministic Game with a roll-once/commit policy until four v2.1 surfaces are public in the DOM — a Smoke token visible to another Operator, a Psychic Probe reaction `choice` Decision, a Freeze Time extra-turn Decision that actually starts the same Seat's next Turn, and an It Has a Child! revival (the Game is still live) — then asserts no deck order or Room token crossed any socket. The policy buys target cards by priority, passes optional choices, and leaves Tokyo with every defender except the revival owner. No test-only server hook exists; the seed is part of the test harness.

## Gates

`pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` on every change. CI runs the Playwright suite twice (`pnpm test:e2e:gate`, which is `playwright test --repeat-each=2`) so an ordering or seed flake cannot pass on a single lucky run. Coverage is reported, not gated: `pnpm test:coverage` prints it and the scenario suite is the real gate.
