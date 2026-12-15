import type { ContentPack } from "./types.js";

/**
 * A small pack for engine tests. It mirrors the real monster ids and keeps
 * display text out of the rules. Ticket 03 replaces it with `base-v1` data for
 * app tests; the engine suite stays small.
 */
export const FIXTURE_PACK: ContentPack = {
  id: "fixture-v1",
  monsters: [
    { id: "alienoid", name: "Alienoid", baseLife: 10 },
    { id: "cyber-bunny", name: "Cyber Bunny", baseLife: 10 },
    { id: "gigazaur", name: "Gigazaur", baseLife: 10 },
    { id: "kraken", name: "Kraken", baseLife: 10 },
    { id: "meka-dragon", name: "Meka Dragon", baseLife: 10 },
    { id: "the-king", name: "The King", baseLife: 10 },
  ],
  cards: [
    {
      id: "fixture.keep.max-life",
      name: "Fixture Keep",
      text: "Fixture only.",
      cost: 3,
      kind: "keep",
      effects: [
        { type: "maxLife", amount: 2 },
        { type: "heal", amount: 2 },
      ],
    },
    {
      id: "fixture.discard.vp",
      name: "Fixture Discard",
      text: "Fixture only.",
      cost: 1,
      kind: "discard",
      effects: [{ type: "gainVp", amount: 1 }],
    },
  ],
};
