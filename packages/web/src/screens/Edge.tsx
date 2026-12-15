import type { CloseReason } from "@kot/protocol";
import { Link } from "../navigation";

/** The initial connect, before any Snapshot exists. */
export function Connecting() {
  return (
    <main className="screen edge">
      <p className="spinner" aria-hidden="true" />
      <p role="status">Connecting…</p>
    </main>
  );
}

export interface EdgeNoticeProps {
  title: string;
  message: string;
}

/** A dead end that is not a Room screen: unknown path, closed Room, kick. */
export function EdgeNotice({ title, message }: EdgeNoticeProps) {
  return (
    <main className="screen edge">
      <h1>{title}</h1>
      <p>{message}</p>
      <Link href="/">Back to home</Link>
    </main>
  );
}

/** Handshake rejections shown on the join screen (v1-screens.md § Edge screens). */
export function joinErrorCopy(reason: CloseReason): string {
  switch (reason) {
    case "unknown_room":
      return "Room not found";
    case "room_full":
      return "This Room is full";
    case "game_in_progress":
      return "A Game is already running in this Room";
    case "token_revoked":
      return "You were removed from this Room";
  }
}

export function closedRoomCopy(reason: CloseReason): EdgeNoticeProps {
  switch (reason) {
    case "unknown_room":
      return { title: "This Room has closed", message: "The Room no longer exists." };
    case "room_full":
      return { title: "This Room is full", message: "All four Seats are taken." };
    case "game_in_progress":
      return {
        title: "A Game is already running in this Room",
        message: "Wait for the crown before joining.",
      };
    case "token_revoked":
      return {
        title: "You were removed from this Room",
        message: "The Host ended your Seat in this Room.",
      };
  }
}
