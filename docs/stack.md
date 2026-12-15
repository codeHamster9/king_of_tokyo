# Stack and repo shape

v1 is a TypeScript monorepo. One Node process serves the built client, the Room routes, and one WebSocket per Operator; every Room lives in memory.

## Runtime

- **Node 24 LTS** — the dev environment is 24.22.
- **pnpm workspaces**, ESM, TypeScript strict, project references.
- **React 19 + Vite** for the browser.
- **Fastify 5** with `@fastify/websocket`, `@fastify/cookie`, and `@fastify/static`.
- **Zod** for validating wire Commands.
- **Biome** for lint and format.
- **Vitest**, **fast-check**, **Playwright**, and **Testing Library** for tests (see `testing.md`).

No database, Redis, Socket.IO, auth provider, or client state library. Each would add a moving part the v1 model does not need.

Pin exact versions in the lockfile at scaffold time; the majors above are the shape, not a frozen list.

## Layout

```
/
  package.json
  pnpm-workspace.yaml
  tsconfig.base.json
  biome.json
  GLOSSARY.md
  docs/
  packages/
    engine/
    content/
    protocol/
    server/
    web/
```

| Package | Owns | Depends on |
|---|---|---|
| `@kot/engine` | Pure rules: `createGame`, `step`, `ContentPack` types. No I/O, clock, sockets, crypto, or database. | nothing |
| `@kot/content` | `base-v1` data: six Monsters, 22 Power cards, display text and art references. No logic. | `engine` (types only) |
| `@kot/protocol` | Wire contract: `Command`, `Snapshot`, `ErrorCode`, Zod schemas. | nothing |
| `@kot/server` | Fastify, Rooms, tokens, policy timers, Snapshot serializer, command dispatch. | `engine`, `content`, `protocol` |
| `@kot/web` | React table; sends Commands and renders Snapshots. | `protocol`, `content` |

Dependency direction is one-way: `web → protocol, content`, `server → engine, content, protocol`, `content → engine` (type-only), `engine` and `protocol` depend on nothing. The browser never imports the engine at runtime.

## Boundaries

- **Engine is pure.** `createGame(seats, pack, rng)` and `step(game, command, pack, rng)` return a new Game, including any Prompt. No `Date.now`, `setTimeout`, `crypto`, fetch, or socket. Production injects a crypto-backed RNG; tests inject a seeded one.
- **Server is the shell.** It owns tokens, timers, the Room map, and the wire mapping. It translates a wire Command into an engine Command, strips `expectedVersion`, and never lets the deck leave the process.
- **Content is data.** The engine validates the pack at load; the client only renders it. The pack id travels in every Snapshot.
- **Protocol is the only shared wire contract.** `GameState` (with the deck) is not exported to the browser; the Snapshot is a projection.

## Dev and build

- `pnpm dev` — `tsx watch` for the server plus a Vite dev server proxying HTTP and `/r/:code/ws`.
- `pnpm build` — `tsc -b` for engine/content/protocol/server, `vite build` for web.
- `pnpm start` — one Node process serving `packages/web/dist`, the `/r/:code/*` SPA fallback, and `/r/:code/ws`.
- Config: `PORT`, `YIELD_SECONDS=30`, `ABANDON_SECONDS=60`, `EMPTY_ROOM_SECONDS=600`, `COOKIE_SECURE`, `MAX_ROOMS=200`, `NODE_ENV`, and `RNG_SEED` (test-only; seeds every Room's RNG so a browser run replays the same dice and Shop. An integer is used directly; any other text is hashed).

## Deployment

- One process behind a TLS reverse proxy; WebSocket upgrade allowed.
- No horizontal scaling in v1: in-memory Rooms and sockets. A restart drops every Room (ADR-0015, ADR-0021).
- Cookie: `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/r/<code>` so a browser can hold two Rooms in two tabs.
- Structured logs through Fastify’s pino; no metrics or tracing in v1.
- `git init` before scaffolding; the repo is currently docs-only.

## Capacity

Many Rooms run at once in one process, one Game each (ADR-0021). Nothing is shared between Rooms except the read-only content pack and the stateless RNG, so there is no contention: each Command is a synchronous `step()` plus a per-Room broadcast, and Rooms interleave on the event loop without waiting on each other.

- **Not truly parallel.** Node is one thread; "parallel games" means interleaved, non-blocking games.
- **The first limit is serialization.** A full Snapshot is built per viewer per accepted Command, so cost is `O(rooms × players × snapshot size)`. Dozens of concurrent Rooms are trivial; hundreds is a measurement, not a guarantee.
- **Memory scales with Rooms,** each holding a small Game, its sockets, and its timers. `MAX_ROOMS` (default 200) is a guardrail against unbounded creation, not a capacity target; `POST /rooms` past it returns `503 room_capacity`.
- **Scaling out is not supported.** A Room's sockets, timers, and state must sit on one process; a second instance would need per-Room affinity or external Room state.
- **A restart ends every Game.** There is no persistence and no recovery.
