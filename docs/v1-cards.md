# v1 Power cards

22 cards (20 names), base game only. Admission rules and deck behaviour are ADR-0016, ADR-0017, and ADR-0018. Costs and effects are the printed base-game values; the text is display only and the engine never parses it.

## Keep (7 cards, 6 names)

| Card | Cost | Effect | Primitives |
|---|---:|---|---|
| Alien Metabolism | 3 | Buying cards costs you 1 less Energy. | `costDelta(-1)` |
| Armor Plating | 4 | Ignore 1 damage. | `damageReduction(1)` |
| Even Bigger | 4 | Maximum Life +2; gain 2 Life when bought. | `maxLife(2)`, `heal(2)` |
| Extra Head ×2 | 7 | You get 1 extra die. | `diceCount(+1)` |
| Giant Brain | 5 | One extra reroll each turn. | `rerolls(+1)` |
| Nova Breath | 7 | Your attacks damage all other monsters. | `attacksHitAll()` |

## Discard (15 cards, 14 names)

| Card | Cost | Effect | Primitives |
|---|---:|---|---|
| Apartment Building | 5 | +3 Victory Points. | `gainVp(3)` |
| Commuter Train | 4 | +2 Victory Points. | `gainVp(2)` |
| Corner Store | 3 | +1 Victory Point. | `gainVp(1)` |
| Energize | 8 | +9 Energy. | `gainEnergy(9)` |
| Evacuation Orders ×2 | 7 | All other monsters lose 5 Victory Points. | `othersLoseVp(5)` |
| Fire Blast | 3 | Deal 2 damage to all other monsters. | `damageAllOthers(2)` |
| Gas Refinery | 6 | +2 Victory Points; deal 3 damage to all other monsters. | `gainVp(2)`, `damageAllOthers(3)` |
| Heal | 3 | Heal 2 damage. | `heal(2)` |
| Jet Fighters | 5 | +5 Victory Points; take 4 damage. | `gainVp(5)`, `damageSelf(4)` |
| National Guard | 3 | +2 Victory Points; take 2 damage. | `gainVp(2)`, `damageSelf(2)` |
| Nuclear Power Plant | 6 | +2 Victory Points; heal 3 damage. | `gainVp(2)`, `heal(3)` |
| Skyscraper | 6 | +4 Victory Points. | `gainVp(4)` |
| Tanks | 4 | +4 Victory Points; take 3 damage. | `gainVp(4)`, `damageSelf(3)` |
| Vast Storm | 6 | +2 Victory Points; each other monster loses 1 Energy per 2 Energy it has, rounded down. | `gainVp(2)`, `othersLoseHalfEnergy()` |

## Rulings that fall out

- Victory Points never fall below 0 in v1; `othersLoseVp(5)` floors at 0. The physical track has no negative.
- `damageAllOthers` and `damageSelf` are card damage, not an Attack: no Yield, no Tokyo entry.
- `damageReduction(1)` applies per damage instance; one Attack is one instance, each card is one instance.
- `Even Bigger` raises the maximum and heals 2 at once; no v1 card can remove it.
- `Extra Head` stacks with its second copy: 8 dice maximum.
- Self-damage can eliminate the buyer. The win check is at the end of the Turn, so a dead buyer does not win.
- `Nova Breath` only changes Attack targets; an Attack on an empty Tokyo still enters instead of damaging.
- Card damage can eliminate a Monster in Tokyo; nobody enters Tokyo, because only an Attack moves a Monster in.
- The deck is never reshuffled; see ADR-0018.
