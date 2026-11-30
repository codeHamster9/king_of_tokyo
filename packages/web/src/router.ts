import type { RoomView } from "@kot/protocol";

/** The three literal screens under a Room, from `docs/v1-screens.md`. */
export type RoomScreen = "lobby" | "table" | "result";

export type ParsedRoute =
  | { readonly kind: "landing" }
  | { readonly kind: "room"; readonly code: string; readonly view: RoomScreen | "bare" }
  | { readonly kind: "unknown" };

/**
 * The path selects the screen; the Snapshot decides whether it is legal. This
 * module owns both halves of that rule and nothing else.
 */
export function parsePath(pathname: string): ParsedRoute {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/" || path === "") {
    return { kind: "landing" };
  }

  const match = /^\/r\/([^/]+)(?:\/(lobby|table|result))?$/.exec(path);
  if (match === null) {
    return { kind: "unknown" };
  }

  const code = (match[1] ?? "").toUpperCase();
  const view = match[2];
  return {
    kind: "room",
    code,
    view: view === "lobby" || view === "table" || view === "result" ? view : "bare",
  };
}

/**
 * Returns the `replace` target for an illegal path, or `null` when the current
 * path renders. The bare path resolves by phase, which is why invite links use
 * it. No target of a redirect is itself illegal, so the matrix cannot loop.
 */
export function resolveRedirect(
  route: Extract<ParsedRoute, { kind: "room" }>,
  room: RoomView,
): string | null {
  const base = `/r/${room.code}`;
  const playing = room.phase === "playing";

  switch (route.view) {
    case "bare":
      return playing ? `${base}/table` : `${base}/lobby`;
    case "lobby":
      return playing ? `${base}/table` : null;
    case "table":
      if (playing) {
        return null;
      }
      return room.lastResult === null ? `${base}/lobby` : `${base}/result`;
    case "result":
      if (playing) {
        return `${base}/table`;
      }
      return room.lastResult === null ? `${base}/lobby` : null;
  }
}

/** The screen a legal route renders. Only meaningful when `resolveRedirect` is null. */
export function screenFor(
  route: Extract<ParsedRoute, { kind: "room" }>,
  room: RoomView,
): RoomScreen | null {
  const redirect = resolveRedirect(route, room);
  if (redirect !== null) {
    return null;
  }
  return room.phase === "playing" ? "table" : route.view === "result" ? "result" : "lobby";
}
