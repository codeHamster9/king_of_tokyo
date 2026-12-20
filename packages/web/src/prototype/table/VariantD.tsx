import type { ReactNode } from "react";
import {
  CardEmblem,
  CrownIcon,
  Die,
  EnergyIcon,
  HeartIcon,
  MonsterPortrait,
  TokyoSkyline,
} from "./Art";
import type { DiceFace, PrototypeGameSix, PrototypeMonster, PrototypeShopSlot } from "./data";

/**
 * Variant D (chosen direction) — six-Seat table:
 * left = players roster, centre = Tokyo board, right = active player + actions,
 * bottom = dice and Shop sharing one dock. Ink & halftone tabletop look from A.
 */
export const VARIANT_D_NAME = "6P Sidebar Table";

const FACE_LABELS: Record<DiceFace, string> = {
  "1": "1",
  "2": "2",
  "3": "3",
  heart: "Heart",
  energy: "Energy",
  smash: "Smash",
};

export function VariantD({ game }: { game: PrototypeGameSix }) {
  const [you] = game.monsters;
  const city = game.monsters.find((monster) => monster.place === "city");
  const bay = game.monsters.find((monster) => monster.place === "bay");

  return (
    <div className="proto proto-d">
      <header className="a-top">
        <span className="a-room">Room {game.roomCode}</span>
        <div className="a-turn">
          <strong>Turn {game.turn}</strong>
          <span>{you.name} · your turn</span>
          <span className="a-phase">{game.phase}</span>
        </div>
        <p className="a-ticker">{game.ticker}</p>
        <div className="a-toggles" aria-hidden="true">
          <span>6 monsters</span>
          <span>Sound on</span>
          <span>Motion on</span>
        </div>
      </header>

      <div className="d-body">
        <aside className="d-sidebar d-players" aria-label="Players">
          <h2>Players</h2>
          <div className="d-roster">
            {game.monsters.map((monster) => (
              <PlayerRow key={monster.id} monster={monster} />
            ))}
          </div>
        </aside>

        <section className="d-arena" aria-label="Arena">
          <span className="d-arena-caption">Tokyo City + Bay · 6 Monsters</span>
          <span className="d-turn-sticker">Your turn!</span>
          <div className="d-board">
            <TokyoSkyline className="d-skyline" />
            <span className="d-board-banner">Tokyo</span>
            <TokyoSlotD place="city" monster={city} className="d-slot-city" />
            <TokyoSlotD place="bay" monster={bay} className="d-slot-bay" />
          </div>
        </section>

        <aside className="d-sidebar d-active-side" aria-label="Active player and actions">
          <span className="d-ribbon">Active player</span>

          <article className="d-active-player">
            <div className="d-active-art">
              <MonsterPortrait monsterId={you.id} className="proto-portrait" />
            </div>
            <div className="d-active-name">
              <strong>{you.name}</strong>
              <span className="d-you-badge">You · Acting</span>
              <span className="d-place-note">Outside Tokyo</span>
            </div>
            <div className="d-stats">
              <DStat
                icon={<HeartIcon className="d-stat-icon" />}
                label="Life"
                value={`${you.life}/${you.maxLife}`}
              />
              <DStat
                icon={<CrownIcon className="d-stat-icon" />}
                label="Victory Points"
                value={`${you.victoryPoints}`}
              />
              <DStat
                icon={<EnergyIcon className="d-stat-icon" />}
                label="Energy"
                value={`${you.energy}`}
              />
            </div>
          </article>

          <article className="d-active-card" aria-label={`Active card: ${game.activeCard.name}`}>
            <div className="d-card-head">
              <span className="d-active-ribbon">Active keep</span>
              <span className="proto-cost">{game.activeCard.cost}</span>
            </div>
            <h3>{game.activeCard.name}</h3>
            <CardEmblem cardId={game.activeCard.id} className="d-active-emblem" />
            <p>{game.activeCard.text}</p>
            <button type="button" className="proto-btn" disabled={you.energy < game.activationCost}>
              Use · {game.activationCost} Energy
            </button>
          </article>

          <div className="d-actions">
            <div className="d-section-head">
              <h2>Actions</h2>
            </div>
            <button type="button" className="proto-btn">
              Sweep · 2 Energy
            </button>
            <button type="button" className="proto-btn is-primary">
              End Turn
            </button>
            <p className="d-hint">Buy cards from the shared bottom dock.</p>
          </div>
        </aside>
      </div>

      <section className="d-bottom" aria-label="Dice and Shop">
        <section className="d-dice-area" aria-label="Dice">
          <div className="d-section-head">
            <h2>Dice</h2>
            <span>Final roll · Throw 2 of 3</span>
          </div>
          <div className="d-dice-row">
            {game.dice.map((face) => (
              <div key={face} className="d-die-cell">
                <Die face={face} />
                <span className="d-die-label">{FACE_LABELS[face]}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="d-shop-area" aria-label="Shop">
          <div className="d-section-head">
            <h2>Shop</h2>
            <span>
              Deck {game.deckCount} · Discard {game.discardCount}
            </span>
          </div>
          <div className="d-shop-row">
            {game.shop.map((slot) => (
              <ShopCardD key={slot.card.id} slot={slot} />
            ))}
          </div>
        </section>
      </section>
    </div>
  );
}

function PlayerRow({ monster }: { monster: PrototypeMonster }) {
  const tag = monster.you
    ? "You"
    : monster.place === "city"
      ? "City"
      : monster.place === "bay"
        ? "Bay"
        : null;
  const tagClass = monster.you ? " is-you" : " is-place";
  return (
    <article
      className={`d-player${monster.you ? " is-you" : ""}`}
      aria-label={`${monster.name} board`}
    >
      <div className="d-player-art">
        <MonsterPortrait monsterId={monster.id} className="proto-portrait" />
      </div>
      <div className="d-player-copy">
        <div className="d-player-name">
          <strong>{monster.name}</strong>
          {tag !== null && <span className={`d-mini-tag${tagClass}`}>{tag}</span>}
        </div>
        <MonsterChipsD monster={monster} />
      </div>
    </article>
  );
}

function MonsterChipsD({ monster }: { monster: PrototypeMonster }) {
  return (
    <div className="d-chips">
      <span title="Life">
        <HeartIcon className="d-chip-icon" />
        {monster.life}/{monster.maxLife}
      </span>
      <span title="Victory Points">
        <CrownIcon className="d-chip-icon" />
        {monster.victoryPoints}
      </span>
      <span title="Energy">
        <EnergyIcon className="d-chip-icon" />
        {monster.energy}
      </span>
    </div>
  );
}

function DStat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="d-stat" title={label}>
      {icon}
      <span className="d-stat-label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function TokyoSlotD({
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
    <article className={`d-slot ${className}`} aria-label={`${label} slot`}>
      <span className="d-slot-label">{label}</span>
      {monster === undefined ? (
        <p className="d-slot-empty">Empty</p>
      ) : (
        <>
          <div className="d-slot-art">
            <MonsterPortrait monsterId={monster.id} className="proto-portrait" />
          </div>
          <div className="d-slot-info">
            <strong>{monster.name}</strong>
            <MonsterChipsD monster={monster} />
          </div>
        </>
      )}
    </article>
  );
}

function ShopCardD({ slot }: { slot: PrototypeShopSlot }) {
  const { card, cost, affordable } = slot;
  return (
    <article
      className={`d-shop-card${affordable ? "" : " is-locked"}`}
      aria-label={`Shop card: ${card.name}`}
    >
      <div className="d-shop-top">
        <span className="proto-cost">{cost}</span>
        <h3>{card.name}</h3>
        <span className={`d-kind d-kind-${card.kind}`}>
          {card.kind === "keep" ? "Keep" : "Discard"}
        </span>
      </div>
      <div className="d-shop-body">
        <CardEmblem cardId={card.id} className="d-shop-emblem" />
        <p>{card.text}</p>
      </div>
      <button type="button" className="proto-btn" disabled={!affordable}>
        Buy
      </button>
    </article>
  );
}
