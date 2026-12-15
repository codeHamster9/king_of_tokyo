export type CreateRoomResult =
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly message: string };

/**
 * `POST /rooms` returns `201 { code }` and sets the Room-scoped token cookie.
 * Capacity (503) is retryable; it never creates a Room or a token.
 */
export async function createRoom(): Promise<CreateRoomResult> {
  let response: Response;
  try {
    response = await fetch("/rooms", { method: "POST" });
  } catch {
    return { ok: false, message: "Could not reach the server. Try again." };
  }

  if (response.status === 201) {
    try {
      const body = (await response.json()) as { code?: unknown };
      if (typeof body.code === "string" && body.code.length === 6) {
        return { ok: true, code: body.code.toUpperCase() };
      }
    } catch {
      // Fall through to the generic failure.
    }
  }

  if (response.status === 503) {
    return { ok: false, message: "The server is at capacity. Try again later." };
  }
  return { ok: false, message: "Could not create a Room. Try again." };
}
