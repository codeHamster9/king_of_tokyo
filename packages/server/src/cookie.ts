/** The Room-scoped identity cookie (ADR-0010). Path keeps two Rooms separate. */
export const ROOM_COOKIE = "kot_room";

export function roomCookiePath(code: string): string {
  return `/r/${code}`;
}

/**
 * Serialized by hand rather than through `reply.setCookie` because a new
 * Operator is minted during the WebSocket upgrade, where there is no reply.
 * The `headers` event on `ws`'s server writes this into the 101 response.
 */
export function serializeRoomCookie(
  token: string,
  code: string,
  options: { secure: boolean },
): string {
  const parts = [
    `${ROOM_COOKIE}=${encodeURIComponent(token)}`,
    `Path=${roomCookiePath(code)}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (options.secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}
