import type { ContentPack } from "@kot/engine";

/**
 * The `base-v1` pack. Ticket 03 fills in the 22 Power cards and their display
 * fields; the rules-relevant Monster data is already the real v1 roster.
 */
export const BASE_V1 = {
  id: "base-v1",
  monsters: [
    { id: "alienoid", name: "Alienoid", art: "monsters/alienoid", baseLife: 10 },
    { id: "cyber-bunny", name: "Cyber Bunny", art: "monsters/cyber-bunny", baseLife: 10 },
    { id: "gigazaur", name: "Gigazaur", art: "monsters/gigazaur", baseLife: 10 },
    { id: "kraken", name: "Kraken", art: "monsters/kraken", baseLife: 10 },
    { id: "meka-dragon", name: "Meka Dragon", art: "monsters/meka-dragon", baseLife: 10 },
    { id: "the-king", name: "The King", art: "monsters/the-king", baseLife: 10 },
  ],
  cards: [],
} satisfies ContentPack;
