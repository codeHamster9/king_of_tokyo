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
import type { PrototypeCard, PrototypeGame, PrototypeMonster, PrototypeShopSlot } from "./data";

/** Variant A — the locked v3 composition: Arena on top, Mat below, Shop rail right. */
export const VARIANT_A_NAME = "Table + Mat";

export function VariantA({ game }: { game: PrototypeGame }) {
  const [you, rival] = game.monsters;
  return (
    <div className="proto proto-a">
      <header className="a-top">
        <span className="a-room">Room {game.roomCode}</span>
        <div className="a-turn">
          <strong>Turn {game.turn}</strong>
          <span>{you.name} · your turn</span>
          <span className="a-phase">{game.phase}</span>
        </div>
        <p className="a-ticker">{game.ticker}</p>
        <div className="a-toggles" aria-hidden="true">
          <span>Sound on</span>
          <span>Motion on</span>
        </div>
      </header>

      <div className="a-main">
        <section className="a-arena" aria-label="Arena">
          <span className="a-arena-caption">Tokyo City · Duel</span>
          <span className="a-turn-sticker">Your turn!</span>
          <div className="a-board">
            <TokyoSkyline className="a-skyline" />
            <span className="a-board-banner">Tokyo</span>
            <div className="a-city-slot">
              <span className="a-slot-label">City</span>
              <div className="a-slot-art">
                <MonsterPortrait monsterId={rival.id} className="proto-portrait" />
              </div>
              <div className="a-slot-info">
                <strong>{rival.name}</strong>
                <Chips monster={rival} />
              </div>
            </div>
          </div>
          <div className="a-you-standee">
            <div className="a-standee-art">
              <MonsterPortrait monsterId={you.id} className="proto-portrait" />
            </div>
            <div className="a-standee-plate">
              <div className="a-standee-name">
                {you.name} <span className="a-you-badge">You</span>
              </div>
              <Chips monster={you} />
            </div>
          </div>
        </section>

        <section className="a-mat" aria-label="Your mat">
          <div className="a-own">
            <div className="a-own-art">
              <MonsterPortrait monsterId={you.id} className="proto-portrait" />
            </div>
            <div className="a-own-head">
              <strong>{you.name}</strong>
              <span className="a-outside">Outside Tokyo</span>
            </div>
            <div className="a-stats">
              <Stat
                icon={<HeartIcon className="a-stat-icon" />}
                label="Life"
                value={`${you.life}/${you.maxLife}`}
              />
              <Stat
                icon={<CrownIcon className="a-stat-icon" />}
                label="Victory Points"
                value={`${you.victoryPoints}`}
              />
              <Stat
                icon={<EnergyIcon className="a-stat-icon" />}
                label="Energy"
                value={`${you.energy}`}
              />
            </div>
          </div>

          <ActiveCardA card={game.activeCard} cost={game.activationCost} energy={you.energy} />

          <div className="a-dice-zone">
            <div className="a-zone-head">
              Dice <span>final roll</span>
            </div>
            <div className="a-dice-row">
              {game.dice.map((face) => (
                <Die key={face} face={face} />
              ))}
            </div>
            <p className="a-dice-caption">1 · 2 · 3 · Heart · Energy · Smash — throw 2 of 3</p>
          </div>

          <div className="a-actions">
            <div className="a-zone-head">Actions</div>
            <button type="button" className="proto-btn">
              Sweep · 2 Energy
            </button>
            <button type="button" className="proto-btn is-primary">
              End Turn
            </button>
            <p className="a-hint">Buy cards from the Shop rail.</p>
          </div>
        </section>

        <aside className="a-shop" aria-label="Shop">
          <div className="a-shop-head">
            <h2>Shop</h2>
            <span>
              Deck {game.deckCount} · Discard {game.discardCount}
            </span>
          </div>
          <div className="a-shop-list">
            {game.shop.map((slot) => (
              <ShopCardA key={slot.card.id} slot={slot} />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

export function Chips({ monster }: { monster: PrototypeMonster }) {
  return (
    <div className="a-chips">
      <span title="Life">
        <HeartIcon className="a-chip-icon" />
        {monster.life}/{monster.maxLife}
      </span>
      <span title="Victory Points">
        <CrownIcon className="a-chip-icon" />
        {monster.victoryPoints}
      </span>
      <span title="Energy">
        <EnergyIcon className="a-chip-icon" />
        {monster.energy}
      </span>
    </div>
  );
}

export function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="a-stat" title={label}>
      {icon}
      <span className="a-stat-label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function ActiveCardA({
  card,
  cost,
  energy,
}: {
  card: PrototypeCard;
  cost: number;
  energy: number;
}) {
  return (
    <article className="a-active" aria-label={`Active card: ${card.name}`}>
      <div className="a-card-top">
        <span className="a-active-ribbon">Active keep</span>
        <span className="proto-cost">{card.cost}</span>
      </div>
      <h3>{card.name}</h3>
      <div className="a-card-body">
        <CardEmblem cardId={card.id} className="a-card-emblem" />
        <p>{card.text}</p>
      </div>
      <button type="button" className="proto-btn" disabled={energy < cost}>
        Use · {cost} Energy
      </button>
    </article>
  );
}

export function ShopCardA({ slot }: { slot: PrototypeShopSlot }) {
  const { card, cost, affordable } = slot;
  return (
    <article
      className={`a-shop-card${affordable ? "" : " is-locked"}`}
      aria-label={`Shop card: ${card.name}`}
    >
      <div className="a-card-top">
        <span className="proto-cost">{cost}</span>
        <h3>{card.name}</h3>
        <span className={`a-kind a-kind-${card.kind}`}>
          {card.kind === "keep" ? "Keep" : "Discard"}
        </span>
      </div>
      <div className="a-card-body">
        <CardEmblem cardId={card.id} className="a-card-emblem" />
        <p>{card.text}</p>
      </div>
      <button type="button" className="proto-btn a-buy" disabled={!affordable}>
        Buy
      </button>
    </article>
  );
}
