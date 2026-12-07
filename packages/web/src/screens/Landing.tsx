import { normalizeRoomCode } from "@kot/protocol";
import { useState } from "react";
import type { CreateRoomResult } from "../api";
import { navigate } from "../navigation";

const ROOM_CODE = /^[0-9A-HJKMNP-TV-Z]{6}$/;

export interface LandingProps {
  createRoom: () => Promise<CreateRoomResult>;
  onJoin: (code: string) => void;
  /** A handshake rejection shown on the join screen (v1-screens.md). */
  error?: string | null;
}

/** `/`: Create Room is HTTP, Join is a code that resolves by phase. */
export function Landing({ createRoom, onJoin, error = null }: LandingProps) {
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  const create = async (): Promise<void> => {
    if (creating) {
      return;
    }
    setCreating(true);
    setMessage(null);
    const result = await createRoom();
    setCreating(false);
    if (result.ok) {
      navigate(`/r/${result.code}/lobby`);
    } else {
      setMessage(result.message);
    }
  };

  const join = (): void => {
    const normalized = normalizeRoomCode(code);
    if (!ROOM_CODE.test(normalized)) {
      setCodeError("Enter a 6-character room code.");
      return;
    }
    setCodeError(null);
    onJoin(normalized);
  };

  return (
    <main className="screen landing">
      <h1>King of Tokyo</h1>
      <p className="tagline">A private digital table for 2–4 Monsters.</p>

      <section className="panel" aria-label="Create a Room">
        <h2>Create a Room</h2>
        <button type="button" disabled={creating} onClick={() => void create()}>
          {creating ? "Creating…" : "Create Room"}
        </button>
      </section>

      <section className="panel" aria-label="Join a Room">
        <h2>Join a Room</h2>
        <label htmlFor="room-code">Room code</label>
        <input
          id="room-code"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={6}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              join();
            }
          }}
        />
        <button type="button" onClick={join}>
          Join
        </button>
        {codeError !== null && <p role="alert">{codeError}</p>}
        {error !== null && <p role="alert">{error}</p>}
        {message !== null && <p role="status">{message}</p>}
      </section>
    </main>
  );
}
