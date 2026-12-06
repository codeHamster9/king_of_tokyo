import { z } from "zod";

/** Crockford base32: no I, L, O, or U. Codes are case-insensitive. */
export const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * Crockford base32 is case-insensitive and treats I/L as 1 and O as 0
 * (ADR-0015). Invite links may arrive in any case.
 *
 * Single-sourced here so protocol v1, protocol v2, and the server share one
 * normalization rule.
 */
export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[ILO]/g, (character) => (character === "O" ? "0" : "1"));
}

export const FACES = ["1", "2", "3", "heart", "energy", "smash"] as const;
export const faceSchema = z.enum(FACES);
export type Face = z.infer<typeof faceSchema>;

/**
 * `protocol.md` lists Outside | City. `ADR-0006` models Bay too, and the engine
 * can place a second Tokyo attacker there, so the wire carries Bay rather than
 * losing a legal engine state.
 */
export const PLACES = ["outside", "city", "bay"] as const;
export const placeSchema = z.enum(PLACES);
export type Place = z.infer<typeof placeSchema>;

export const versionSchema = z.number().int().nonnegative();
export type Version = z.infer<typeof versionSchema>;

export const monsterIdSchema = z.string().min(1);
export const cardIdSchema = z.string().min(1);
export const isoDateTimeSchema = z.iso.datetime();
