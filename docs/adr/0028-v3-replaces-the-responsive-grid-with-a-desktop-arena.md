# v3 replaces the responsive grid with a desktop arena and table + mat

v2 plan decision 18 made the six-Seat table a responsive grid with an anchored
own board and one Tokyo region. v2.1 has shipped on that grid. v3's goal is
the tabletop illusion: Tokyo at the centre with Monsters around it, your own
board as a mat in front of you.

v3 supersedes the grid and responsive clauses of v2 plan decision 18 and is
desktop-only:

- **Viewport**: 1440×900 minimum, 1920×1080 design target; more air at 1920.
  Below 1440×900 the app shows a token-styled "needs a wider window" notice,
  not a broken table. Phone and tablet layouts and their tests are dropped;
  ADR-0003 already requires one Operator per browser, so there is no hotseat.
- **Geometry**: a hybrid arena — Tokyo City/Bay at the centre, Monster
  standees clockwise around it with your Seat at 6 o'clock — plus a bottom mat
  for your own board, keeps, activation, dice and action bar, and a right-hand
  Shop rail. Bay opens beside City only at 5–6 living Monsters.
- **Screens**: full art, motion and sound on table and result; landing, lobby
  and edge screens get the design tokens only. Monster portraits are content
  art and replace the placeholder SVGs wherever Monster art already renders.
- **Avatars**: no per-Operator identity in v3.

Control flow, Commands, the control matrix, route redirects and decision
semantics do not change (`docs/v2-screens.md` remains canonical); only the
presentation is rebuilt.

Consequences: the web table is rewritten and existing Testing Library and
Playwright DOM assertions move with it; layout follows `docs/v3-screens.md`;
motion and sound honour the reduced-motion and mute policies; the work is
staged as v3.0 (structure and art) then v3.1 (events, motion, audio).
