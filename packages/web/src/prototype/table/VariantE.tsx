import {
  CardEmblem,
  CrownIcon,
  Die,
  EnergyIcon,
  HeartIcon,
  MonsterPortrait,
  TokyoSkyline,
} from "./Art";
import type { PrototypeGameSix, PrototypeMonster } from "./data";
import { ShopRowC } from "./VariantC";

/** Variant E — C's noir ink zine with a six-Monster roster and City + Bay. */
export const VARIANT_E_NAME = "6P Noir Ink Zine";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function VariantE({ game }: { game: PrototypeGameSix }) {
  const [you] = game.monsters;
  const city = game.monsters.find((monster) => monster.place === "city");
  const bay = game.monsters.find((monster) => monster.place === "bay");

  return (
    <div className="proto proto-c proto-e">
      <header className="c-head">
        <span className="c-room">Room {game.roomCode}</span>
        <span className="c-turn">
          Turn {pad(game.turn)} / {you.name} / {game.phase}
        </span>
        <span className="c-ticker">{game.ticker}</span>
      </header>

      <main className="c-grid">
        <aside className="c-monsters e-roster" aria-label="Monsters">
          {game.monsters.map((monster, index) => (
            <MonsterRowE key={monster.id} monster={monster} seat={index + 1} />
          ))}
        </aside>

        <section className="c-arena" aria-label="Tokyo arena">
          <div className="c-arena-head">
            <span>Tokyo City + Bay</span>
            <span>6 Monsters</span>
          </div>
          <div className="c-skyline-wrap">
            <TokyoSkyline className="c-skyline" />
            <SlotE place="city" monster={city} className="e-slot-city" />
            <SlotE place="bay" monster={bay} className="e-slot-bay" />
          </div>
          <div className="c-dice-bar">
            <div className="c-dice">
              {game.dice.map((face) => (
                <Die key={face} face={face} />
              ))}
            </div>
            <div className="c-actions">
              <button type="button" className="proto-btn">
                Sweep · 2
              </button>
              <button type="button" className="proto-btn is-primary">
                End Turn
              </button>
            </div>
          </div>
        </section>

        <aside className="c-shop" aria-label="Shop">
          <div className="c-shop-head">
            <h2>Shop</h2>
            <span>
              03 cards · Deck {game.deckCount} · Discard {game.discardCount}
            </span>
          </div>
          <div className="c-shop-list">
            {game.shop.map((slot, index) => (
              <ShopRowC key={slot.card.id} slot={slot} index={index} />
            ))}
          </div>
          <article className="c-active" aria-label={`Active card: ${game.activeCard.name}`}>
            <span className="c-active-tape">Active keep · {you.name}</span>
            <div className="c-active-copy">
              <h3>{game.activeCard.name}</h3>
              <p>{game.activeCard.text}</p>
              <button
                type="button"
                className="proto-btn is-primary"
                disabled={you.energy < game.activationCost}
              >
                Use · {game.activationCost} Energy
              </button>
            </div>
            <CardEmblem cardId={game.activeCard.id} className="c-emblem" />
          </article>
        </aside>
      </main>
    </div>
  );
}

function MonsterRowE({ monster, seat }: { monster: PrototypeMonster; seat: number }) {
  const tag = monster.you
    ? "You · Acting"
    : monster.place === "city"
      ? "City"
      : monster.place === "bay"
        ? "Bay"
        : "Outside";
  const tagClass = monster.you ? " is-you" : monster.place === "outside" ? " is-ink" : "";
  return (
    <article
      className={`e-monster${monster.you ? " is-you" : ""}`}
      aria-label={`${monster.name} board`}
    >
      <span className="e-seat">{pad(seat)}</span>
      <div className="e-portrait">
        <MonsterPortrait monsterId={monster.id} className="proto-portrait" />
      </div>
      <div className="e-copy">
        <h2 className="e-name">{monster.name}</h2>
        <span className={`e-tag${tagClass}`}>{tag}</span>
        <div className="e-stats">
          <span className="e-stat" title="Life">
            <HeartIcon className="e-stat-icon" />
            <strong>{pad(monster.life)}</strong>
            <small>/{monster.maxLife}</small>
          </span>
          <span className="e-stat" title="Victory Points">
            <CrownIcon className="e-stat-icon" />
            <strong>{pad(monster.victoryPoints)}</strong>
          </span>
          <span className="e-stat" title="Energy">
            <EnergyIcon className="e-stat-icon" />
            <strong>{pad(monster.energy)}</strong>
          </span>
        </div>
      </div>
    </article>
  );
}

function SlotE({
  place,
  monster,
  className,
}: {
  place: "city" | "bay";
  monster: PrototypeMonster | undefined;
  className: string;
}) {
  const label = place === "city" ? "City" : "Bay";
  return (
    <article className={`c-city-slot e-slot ${className}`} aria-label={`${label} slot`}>
      {monster === undefined ? (
        <div>
          <span className="c-city-label">{label}</span>
          <strong>Empty</strong>
        </div>
      ) : (
        <>
          <div className="c-city-art">
            <MonsterPortrait monsterId={monster.id} className="proto-portrait" />
          </div>
          <div>
            <span className="c-city-label">{label}</span>
            <strong>{monster.name}</strong>
          </div>
        </>
      )}
    </article>
  );
}
