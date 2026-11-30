# Power cards are data, not code

A Content-pack card is an id, title, text, art, cost, Keep/Discard type, and an `effects` list of typed primitives — `gainVp`, `heal`, `damageAllOthers`, `maxLife`, `diceCount`, `costDelta`, and so on. The engine owns the primitive set, validates every card at load, and never parses printed text. A card that needs a primitive we do not have is not in v1.
