import type { Rng } from "./types.js";

/**
 * A deterministic, dependency-free RNG (mulberry32) for tests and reproducible
 * Games. It never reads the clock and performs no I/O.
 */
export function createSeededRng(seed: number | string): Rng {
  let state = typeof seed === "number" ? hashNumber(seed) : hashString(seed);
  return {
    nextInt(maxExclusive: number): number {
      if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
        throw new RangeError(`maxExclusive must be a positive integer, got ${maxExclusive}`);
      }
      state = (state + 0x6d2b79f5) | 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      const unit = ((value ^ (value >>> 14)) >>> 0) / 0x1_0000_0000;
      return Math.floor(unit * maxExclusive);
    },
  };
}

function hashNumber(seed: number): number {
  if (!Number.isFinite(seed)) {
    throw new RangeError(`seed must be finite, got ${seed}`);
  }
  return Math.trunc(seed) >>> 0;
}

function hashString(seed: string): number {
  // FNV-1a, 32-bit.
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
