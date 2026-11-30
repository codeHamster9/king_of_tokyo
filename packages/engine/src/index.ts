export const ENGINE_VERSION = "0.0.0";

export type Face = "1" | "2" | "3" | "heart" | "energy" | "smash";

export interface ContentPack {
  readonly id: string;
}

export interface Rng {
  nextInt(maxExclusive: number): number;
}
