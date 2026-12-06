# Trigger effects are typed data

v1 cards are static or resolve once when bought (ADR-0017). v2.1 adds triggers: on attack, on damage, on Energy gain, on buy, on death, at end of turn, and on roll patterns.

A trigger is **data** in the engine contract: the event it listens for, an optional condition, and ordered effects. The engine owns resolution order. The content pack remains non-executable — no per-card functions and no scripting language (ADR-0016).

A small set of cards cannot be expressed as data: Mimic, It Has a Child, Parasitic Tentacles, and the extra-turn cards. Those use named special primitives, validated at load and implemented once in the engine. Every other card uses the shared trigger schema.

Supersedes ADR-0017.
