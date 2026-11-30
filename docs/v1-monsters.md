# v1 Monsters

Six Monsters, cosmetic only. The base game gives them no asymmetric ability, and v1 adds none: every Monster starts at 10 Life and 0 Victory Points, and differs only in id, name, and art. Evolution cards (Power Up!) and the Dark Edition roster are out of scope.

| Id | Name | Art key | Base Life |
|---|---|---|---:|
| `alienoid` | Alienoid | `monsters/alienoid` | 10 |
| `cyber-bunny` | Cyber Bunny | `monsters/cyber-bunny` | 10 |
| `gigazaur` | Gigazaur | `monsters/gigazaur` | 10 |
| `kraken` | Kraken | `monsters/kraken` | 10 |
| `meka-dragon` | Meka Dragon | `monsters/meka-dragon` | 10 |
| `the-king` | The King | `monsters/the-king` | 10 |

## Rules

- A Monster may be claimed by at most one Seat per Room at a time; the claim survives the crown and is reused in the rematch (ADR-0015).
- A claim is not a Seat. Releasing a Monster frees it for another Seat and clears Ready.
- `maxLife` is 10 unless a card changes it; `Even Bigger` is the only v1 card that does (`+2`).
- Display text and art are part of the `base-v1` content pack. The engine knows only the id, base Life, and `maxLife` arithmetic.

## Content validation

The pack test asserts exactly six Monsters, unique ids and names, and base Life 10 for every one.
