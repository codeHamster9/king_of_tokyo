# Ambiguous base rules use documented readings

The base rulebook is silent on several v2 cases. These are the project's rulings; a later change is a rules change, not a bug fix.

- **Bay closure.** Bay closes when 4 or fewer Monsters remain, immediately and even off-turn. A displaced occupant moves to City if free, otherwise Outside. The move scores no entry VP and creates no Decision. If the elimination happens during an Attack that already wounded a surviving Bay defender, closure waits for that Yield set to resolve (so the Decision still reports `place: bay`) and then runs before entry.
- **Two wounded defenders.** Monsters in City and Bay wounded by one Attack answer independently; resolve as a set, not an order (ADR-0023).
- **Death from Above.** +1 VP only if it actually takes Tokyo. Other Monsters Yield first, then it enters City if free, otherwise Bay.
- **Rooting for the Underdog.** Every Monster tied for fewest Victory Points gains 1.
- **Healing Ray.** The healer chooses the target and amount; the target cannot refuse and pays 2 Energy per Life healed, up to what it has. No overheal.
- **Deck exhaustion.** Never reshuffle; the Shop shrinks (carried from v1, ADR-0022).
- **Forced relocation.** A Bay→City move at closure is not an Attack and cannot trigger Yield or reactions that require a Wound.
