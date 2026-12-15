/**
 * The wire contract from `docs/protocol.md`. Protocol v2 is the only wire the
 * packages speak: `IDA-30` removed the v1 exports in favour of the clean break
 * the v2 plan locks in. Everything below is re-exported from `v2.ts` so the
 * browser and server import plain names (`Snapshot`, `Command`, `Decision`)
 * rather than a version namespace.
 *
 * `@kot/protocol` deliberately has no dependency: it must be safe for the
 * browser to import at runtime.
 */

export type { Face, Place, Version } from "./common.js";
export {
  cardIdSchema,
  FACES,
  faceSchema,
  isoDateTimeSchema,
  monsterIdSchema,
  PLACES,
  placeSchema,
  versionSchema,
} from "./common.js";

export * from "./v2.js";
