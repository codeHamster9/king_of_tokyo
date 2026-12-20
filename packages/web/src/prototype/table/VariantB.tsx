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

/** Variant B — comic splash page: tilted masthead, full-bleed splash, dense bottom strip. */
export const VARIANT_B_NAME = "Splash Page";

export function VariantB({ game }: { game: PrototypeGame }) {
  const [you, rival] = game.monsters;
  return (
    <div className="proto proto-b">
      <header className="b-masthead">
        <span className="b-issue">
          Room {game.roomCode} · Issue #{game.turn}
        </span>
        <h1 className="b-title">King of Tokyo</h1>
        <span className="b-turnbox">
          {you.name}&apos;s turn · {game.phase}
        </span>
      </header>

      <div className="b-page">
        <section className="b-splash" aria-label="Tokyo arena">
          <TokyoSkyline className="b-skyline" />
          <span className="b-burst">
            <span>
              Your
              <br />
              Turn!
            </span>
          </span>

          <div className="b-fighter b-fighter-you">
            <div className="b-portrait b-portrait-you">
              <MonsterPortrait monsterId={you.id} className="proto-portrait" />
            </div>
            <div className="b-plate">
              <span className="b-you-tag">You · Acting</span>
              <strong>{you.name}</strong>
              <ChipsB monster={you} />
            </div>
          </div>

          <div className="b-fighter b-fighter-rival">
            <div className="b-plate b-plate-rival">
              <span className="b-city-tag">In Tokyo City!</span>
              <strong>{rival.name}</strong>
              <ChipsB monster={rival} />
            </div>
            <div className="b-portrait b-portrait-rival">
              <MonsterPortrait monsterId={rival.id} className="proto-portrait" />
            </div>
          </div>

          <span className="b-caption">Tokyo City · Duel · {game.ticker}</span>
        </section>

        <div className="b-strip">
          <section className="b-panel b-panel-you" aria-label="Your monster">
            <h2>Your Monster</h2>
            <div className="b-you-body">
              <div className="b-stats">
                <BigStat
                  icon={<HeartIcon className="b-stat-icon" />}
                  label="Life"
                  value={`${you.life}/${you.maxLife}`}
                />
                <BigStat
                  icon={<CrownIcon className="b-stat-icon" />}
                  label="Victory"
                  value={`${you.victoryPoints}`}
                />
                <BigStat
                  icon={<EnergyIcon className="b-stat-icon" />}
                  label="Energy"
                  value={`${you.energy}`}
                />
              </div>
              <ActiveCardB card={game.activeCard} cost={game.activationCost} energy={you.energy} />
              <div className="b-actions">
                <button type="button" className="proto-btn is-primary b-end">
                  End Turn
                </button>
                <button type="button" className="proto-btn">
                  Sweep · 2
                </button>
              </div>
            </div>
          </section>

          <section className="b-panel b-panel-dice" aria-label="Dice">
            <h2>The Roll</h2>
            <div className="b-dice">
              {game.dice.map((face) => (
                <Die key={face} face={face} />
              ))}
            </div>
            <p className="b-small">Throw 2 of 3 — settled</p>
          </section>

          <section className="b-panel b-panel-shop" aria-label="Shop">
            <h2>Shop</h2>
            <div className="b-shop-row">
              {game.shop.map((slot) => (
                <ShopCardB key={slot.card.id} slot={slot} />
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function ChipsB({ monster }: { monster: PrototypeMonster }) {
  return (
    <div className="b-chips">
      <span title="Life">
        <HeartIcon className="b-chip-icon" />
        {monster.life}/{monster.maxLife}
      </span>
      <span title="Victory Points">
        <CrownIcon className="b-chip-icon" />
        {monster.victoryPoints}
      </span>
      <span title="Energy">
        <EnergyIcon className="b-chip-icon" />
        {monster.energy}
      </span>
    </div>
  );
}

function BigStat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="b-stat" title={label}>
      {icon}
      <span>
        <strong>{value}</strong>
        <small>{label}</small>
      </span>
    </div>
  );
}

function ActiveCardB({
  card,
  cost,
  energy,
}: {
  card: PrototypeCard;
  cost: number;
  energy: number;
}) {
  return (
    <article className="b-active" aria-label={`Active card: ${card.name}`}>
      <span className="b-active-tag">Active keep</span>
      <div className="b-active-head">
        <h3>{card.name}</h3>
        <span className="proto-cost">{card.cost}</span>
      </div>
      <CardEmblem cardId={card.id} className="b-card-emblem" />
      <p>{card.text}</p>
      <button type="button" className="proto-btn" disabled={energy < cost}>
        Use · {cost} Energy
      </button>
    </article>
  );
}

function ShopCardB({ slot }: { slot: PrototypeShopSlot }) {
  const { card, cost, affordable } = slot;
  return (
    <article
      className={`b-shop-card${affordable ? "" : " is-locked"}`}
      aria-label={`Shop card: ${card.name}`}
    >
      <div className="b-card-top">
        <span className="proto-cost">{cost}</span>
        <h3>{card.name}</h3>
      </div>
      <span className={`b-kind b-kind-${card.kind}`}>
        {card.kind === "keep" ? "Keep" : "Discard"}
      </span>
      <CardEmblem cardId={card.id} className="b-card-emblem" />
      <p>{card.text}</p>
      <button type="button" className="proto-btn" disabled={!affordable}>
        Buy
      </button>
    </article>
  );
}
