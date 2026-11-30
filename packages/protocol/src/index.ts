import { z } from "zod";

export const PROTOCOL_VERSION = 1;

export const versionSchema = z.number().int().nonnegative();
export type Version = z.infer<typeof versionSchema>;
