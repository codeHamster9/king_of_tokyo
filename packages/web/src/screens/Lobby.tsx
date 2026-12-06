import { BASE_V2 } from "@kot/content";
import type { RoomSeat, RoomView, Snapshot } from "@kot/protocol";
import { useState } from "react";
import { monsterArtUrl, monsterById } from "../display";
import { Link } from "../navigation";
import type { CommandBody } from "../store";

export interface LobbyProps {
  snapshot: Snapshot;
  disabled?: boolean;
  onCommand: (command: CommandBody) => void;
}

/**
 * The lobby is read-only except for the controls on your own card and the
 * Host's bar. Every button is enabled from the Snapshot, never from a local
 * guess about what the server would accept. It always renders six Seat cards;
 * an unoccupied Seat shows "Empty".
 */
export function Lobby({ snapshot, disabled = false, onCommand }: LobbyProps) {
  const { room, you } = snapshot;
  const occupied = room.seats.filter((seat) => seat.occupied);
  const connected = occupied.filter((seat) => seat.connected);
  const startReason = startDisabledReason(room);
  const joinUrl = `${window.location.origin}/r/${room.code}`;

  return (
    <main className="screen lobby">
      <header className="topbar">
        <p>
          Room <strong>{room.code}</strong>
        </p>
        <p>
          {connected.length} of {occupied.length} players connected
        </p>
        {you.isHost && <span className="badge">Host</span>}
      </header>

      <div className="join-link">
        <label htmlFor="join-link">Join link</label>
        <input id="join-link" type="text" readOnly value={joinUrl} />
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            void navigator.clipboard?.writeText(joinUrl).catch(() => undefined);
          }}
        >
          Copy link
        </button>
      </div>

      <section className="seats" aria-label="Seats">
        {room.seats.map((seat) => (
          <SeatCard
            key={seat.seat}
            seat={seat}
            seats={room.seats}
            hostSeat={room.hostSeat}
            isYou={seat.seat === you.seat}
            canKick={
              you.isHost && room.phase === "lobby" && seat.occupied && seat.seat !== you.seat
            }
            disabled={disabled}
            onCommand={onCommand}
          />
        ))}
      </section>

      {you.isHost && (
        <section className="host-bar" aria-label="Host controls">
          <button
            type="button"
            disabled={disabled || startReason !== null}
            onClick={() => onCommand({ type: "startGame" })}
          >
            Start Game
          </button>
          {startReason !== null && <p role="status">{startReason}</p>}
        </section>
      )}

      {room.lastResult !== null && <Link href={`/r/${room.code}/result`}>View last result</Link>}
    </main>
  );
}

interface SeatCardProps {
  seat: RoomSeat;
  seats: RoomSeat[];
  hostSeat: number;
  isYou: boolean;
  canKick: boolean;
  disabled: boolean;
  onCommand: (command: CommandBody) => void;
}

function SeatCard({ seat, seats, hostSeat, isYou, canKick, disabled, onCommand }: SeatCardProps) {
  const monster = monsterById(seat.monsterId);
  const [picked, setPicked] = useState("");
  const label = `Seat ${seat.seat + 1}${monster === undefined ? "" : `: ${monster.name}`}`;

  return (
    <article
      className={`seat-card${isYou ? " is-you" : ""}${seat.occupied ? "" : " is-empty"}`}
      aria-label={label}
      data-seat={seat.seat}
      data-testid={`seat-${seat.seat}`}
      data-occupied={seat.occupied}
    >
      <header>
        <h3>Seat {seat.seat + 1}</h3>
        {isYou && <span className="badge">You</span>}
        {seat.seat === hostSeat && <span className="badge">Host</span>}
        {seat.occupied && (
          <span
            className={`dot ${seat.connected ? "is-on" : "is-off"}`}
            role="img"
            aria-label={seat.connected ? "Connected" : "Disconnected"}
          />
        )}
      </header>

      {monster === undefined ? (
        <p className="monster-name empty">Empty</p>
      ) : (
        <p className="monster-name">
          <img className="monster-art" src={monsterArtUrl(seat.monsterId) ?? ""} alt="" />
          {monster.name}
        </p>
      )}

      {seat.occupied && <p className="seat-state">{seat.ready ? "Ready" : "Not ready"}</p>}

      {isYou && seat.monsterId === null && (
        <div className="claim">
          <select
            aria-label="Monster"
            value={picked}
            disabled={disabled}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="">Select a Monster</option>
            {BASE_V2.monsters.map((choice) => (
              <option
                key={choice.id}
                value={choice.id}
                disabled={monsterClaimedByOther(choice.id, seat.seat, seats)}
              >
                {choice.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={disabled || picked === ""}
            onClick={() => onCommand({ type: "claimMonster", monsterId: picked })}
          >
            Claim
          </button>
        </div>
      )}

      {isYou && seat.monsterId !== null && (
        <div className="own-actions">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onCommand({ type: "releaseMonster" })}
          >
            Release
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onCommand({ type: "setReady", ready: !seat.ready })}
          >
            {seat.ready ? "Unready" : "Ready"}
          </button>
        </div>
      )}

      {canKick && (
        <button
          type="button"
          aria-label={`Kick Seat ${seat.seat + 1}`}
          disabled={disabled}
          onClick={() => onCommand({ type: "kick", seat: seat.seat })}
        >
          Kick
        </button>
      )}
    </article>
  );
}

function monsterClaimedByOther(monsterId: string, ownSeat: number, seats: RoomSeat[]): boolean {
  return seats.some((seat) => seat.seat !== ownSeat && seat.monsterId === monsterId);
}

export function startDisabledReason(room: RoomView): string | null {
  const occupied = room.seats.filter((seat) => seat.occupied);
  if (occupied.length < 2) {
    return "A Game needs 2–6 players.";
  }
  if (occupied.some((seat) => seat.monsterId === null)) {
    return "Every player must pick a Monster.";
  }
  if (occupied.some((seat) => !seat.ready)) {
    return "Every player must be ready.";
  }
  return null;
}
