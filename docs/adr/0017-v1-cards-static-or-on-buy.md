# v1 cards are choice-free and trigger-free

Superseded by ADR-0024.

Every v1 Power card is either a Keep static or resolves once when bought. No start-of-turn, end-of-turn, on-attack, on-damage, or on-yield triggers, and no card asks its controller for a target, an optional payment, or any other choice. Yield remains the only Prompt. The engine has one pause point, and ADR-0012’s fixed batch never has to interleave with card triggers.
