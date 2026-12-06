# King of Tokyo — v1

Online, 2–4 player King of Tokyo. The server owns the Game; the browser renders versioned Snapshots.

Design docs are the source of truth:

- `GLOSSARY.md`
- `docs/adr/0001–0021`
- `docs/v1-cards.md`, `docs/v1-monsters.md`, `docs/v1-screens.md` (v1 baseline), `docs/v2-screens.md`
- `docs/protocol.md`, `docs/state.md`, `docs/stack.md`, `docs/testing.md`

## Commands

```sh
pnpm install
pnpm dev        # server on :3000, web on :5173
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm start      # built server + client on :3000
```

## Layout

| Package | Owns |
|---|---|
| `@kot/engine` | Pure rules, no I/O or clock |
| `@kot/content` | `base-v1` Monsters and Power cards |
| `@kot/protocol` | Wire Commands, Snapshots, Zod schemas |
| `@kot/server` | Fastify, Rooms, tokens, clocks, Snapshot projection |
| `@kot/web` | React table: renders Snapshots, sends Commands |
