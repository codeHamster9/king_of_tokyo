# Content art stays in the Content pack; presentation assets have their own map

ADR-0001 made the Content pack the home of display names, art and card text,
and kept the engine ignorant of them. v3 adds art that is not content: table
surface, Tokyo board, card frames, icons, dice faces, token icons and crown
art.

Content art — the six Monster portraits and any future card illustrations —
stays in the Content pack under its `art` keys. A presentation asset map owns
the table, board, frames, icons, dice and token art, keyed by content ids
where it needs them (face names, token kinds, card frames). Components resolve
assets through the map; there are no hard-coded asset paths.

Packs stay swappable: a different content pack can bring different portraits
without carrying UI chrome, and a presentation pack can change the table
without touching rules or content. v3 ships original art (commissioned hero
art plus hand-authored vector UI); distribution remains undecided, and an
unofficial art pack can live outside the repo.

Consequences: `monsterArtUrl`-style lookups move behind the asset map; the
asset manifest is documented by the v3.0 asset ticket; V4's AI-assisted and
illustrated-card work swaps content art only.
