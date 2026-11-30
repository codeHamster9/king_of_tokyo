# TypeScript monorepo with a pure engine

The rules engine is its own package with no I/O: no clock, no sockets, no crypto, no database. It takes a Content pack, an injected RNG, and a Command, and returns the next Game including any Prompt. The server is a thin shell that owns Rooms, tokens, timers, and Snapshot serialization; the browser is a renderer that never applies a Command. This is ADR-0008 made structural: the package boundary, not discipline, keeps the deck and the rules out of the client and keeps the engine reproducible under test.
