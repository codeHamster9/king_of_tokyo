import type { ResultView, Snapshot } from "@kot/protocol";
import { monsterName } from "../display";
import { Link } from "../navigation";

export interface ResultProps {
  snapshot: Snapshot;
}

/**
 * Rendered from `room.lastResult` alone. The Game is already gone at the
 * crown, and this screen mutates nothing; Back to lobby is a link.
 */
export function Result({ snapshot }: ResultProps) {
  const { room } = snapshot;
  const result = room.lastResult;
  if (result === null) {
    return null;
  }

  const winner =
    result.winnerSeat === null
      ? undefined
      : result.standings.find((standing) => standing.seat === result.winnerSeat);

  return (
    <main className="screen result">
      <header className="topbar">
        <p>
          Room <strong>{room.code}</strong>
        </p>
        <p>Game {room.gameNumber}</p>
      </header>

      <section className="winner" aria-label="Winner">
        {winner === undefined ? (
          <>
            <h2>No winner</h2>
            <p>Every Monster was eliminated.</p>
          </>
        ) : (
          <>
            <h2>{monsterName(winner.monsterId)} wins</h2>
            <p>
              {winner.vp} Victory Points · {winner.life} Life
            </p>
          </>
        )}
      </section>

      <Standings result={result} />

      <Link href={`/r/${room.code}/lobby`}>Back to lobby</Link>
    </main>
  );
}

function Standings({ result }: { result: ResultView }) {
  return (
    <table className="standings">
      <caption>Standings</caption>
      <thead>
        <tr>
          <th scope="col">Place</th>
          <th scope="col">Seat</th>
          <th scope="col">Monster</th>
          <th scope="col">Victory Points</th>
          <th scope="col">Life</th>
          <th scope="col">Eliminated</th>
        </tr>
      </thead>
      <tbody>
        {result.standings.map((standing, index) => (
          <tr key={standing.seat}>
            <td>{index + 1}</td>
            <td>{standing.seat + 1}</td>
            <td>{monsterName(standing.monsterId)}</td>
            <td>{standing.vp}</td>
            <td>{standing.life}</td>
            <td>{standing.eliminated ? "Yes" : "No"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
