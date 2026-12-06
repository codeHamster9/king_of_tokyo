# Resolve Dice is one commit; Tokyo entry is last

Extended by ADR-0023: decisions may pause the batch; the fixed order and last-entry rule still hold.

After up to three throws the Operator commits the whole roll once. There is no per-face Command and no Operator-chosen order: the engine applies numbered sets, Energy, Hearts, and the Attack in a fixed order. All Smash faces are one Attack, and the defender’s Yield decision follows its Wounds. Entering Tokyo — whether Tokyo was empty, the defender Yields, or the defender is eliminated — is the last action of the step, after every other effect. An Outside roller that clears Tokyo therefore heals with its Hearts before it enters. Supersedes ADR-0007.
