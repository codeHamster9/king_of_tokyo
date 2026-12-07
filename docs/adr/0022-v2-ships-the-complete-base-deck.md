# v2 ships the complete base deck

v1's deck is the supported subset (ADR-0018). v2 uses the complete base-game deck: 66 cards across 64 names — 18 Discard cards (17 names) and 48 Keep cards (47 names), with Evacuation Orders and Extra Head doubled.

The work is split by pause point. v2.0 admits every card that resolves inside the existing pauses: immediate Discard effects and purely static Keep modifiers. v2.1 admits the rest: triggers, reactions, target/payment/die choices, tokens, hidden information, transfer, extra turns, and revival.

The deck still never reshuffles and the Shop still shrinks when it empties (ADR-0018's exhaustion behaviour carries over). Content stays data (ADR-0016); the engine validates the complete counts at load.

Supersedes ADR-0018.
