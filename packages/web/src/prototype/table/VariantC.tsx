import {
  CardEmblem,
  CrownIcon,
  Die,
  EnergyIcon,
  HeartIcon,
  MonsterPortrait,
  TokyoSkyline,
} from "./Art";
import type { PrototypeGame, PrototypeMonster, PrototypeShopSlot } from "./data";

/** Variant C — noir ink zine: three vertical rails, monochrome art, one red spot. */
export const VARIANT_C_NAME = "Noir Ink Zine";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function VariantC({ game }: { game: PrototypeGame }) {
  const [you, rival] = game.monsters;
  return (
    <div className="proto proto-c">
      <header className="c-head">
        <span className="c-room">Room {game.roomCode}</span>
        <span className="c-turn">
          Turn {pad(game.turn)} / {you.name} / {game.phase}
        </span>
        <span className="c-ticker">{game.ticker}</span>
      </header>

      <main className="c-grid">
        <aside className="c-monsters" aria-label="Monsters">
          <MonsterPoster monster={you} folio="01" stamp="You · Acting" />
          <MonsterPoster monster={rival} folio="02" stamp="In Tokyo City" />
        </aside>

        <section className="c-arena" aria-label="Tokyo arena">
          <div className="c-arena-head">
            <span>Tokyo City</span>
            <span>Duel · 2 monsters</span>
          </div>
          <div className="c-skyline-wrap">
            <TokyoSkyline className="c-skyline" />
            <div className="c-city-slot">
              <div className="c-city-art">
                <MonsterPortrait monsterId={rival.id} className="proto-portrait" />
              </div>
              <div>
                <span className="c-city-label">City</span>
                <strong>{rival.name}</strong>
              </div>
            </div>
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

function MonsterPoster({
  monster,
  folio,
  stamp,
}: {
  monster: PrototypeMonster;
  folio: string;
  stamp: string;
}) {
  return (
    <article className={`c-monster${monster.you ? " is-you" : " is-rival"}`}>
      <span className="c-monster-folio">{folio}</span>
      <div className="c-portrait-box">
        <MonsterPortrait monsterId={monster.id} className="proto-portrait" />
      </div>
      <div className="c-monster-copy">
        <span className="c-stamp">{stamp}</span>
        <h2>{monster.name}</h2>
        <div className="c-stats">
          <span className="c-stat" title="Life">
            <HeartIcon className="c-stat-icon" />
            <strong>{pad(monster.life)}</strong>
            <span>/{monster.maxLife} life</span>
          </span>
          <span className="c-stat" title="Victory Points">
            <CrownIcon className="c-stat-icon" />
            <strong>{pad(monster.victoryPoints)}</strong>
            <span>victory</span>
          </span>
          <span className="c-stat" title="Energy">
            <EnergyIcon className="c-stat-icon" />
            <strong>{pad(monster.energy)}</strong>
            <span>energy</span>
          </span>
        </div>
      </div>
    </article>
  );
}

export function ShopRowC({ slot, index }: { slot: PrototypeShopSlot; index: number }) {
  const { card, cost, affordable } = slot;
  return (
    <article
      className={`c-shop-item${affordable ? "" : " is-locked"}`}
      aria-label={`Shop card: ${card.name}`}
    >
      <span className="c-folio">{pad(index + 1)}</span>
      <div className="c-card-copy">
        <strong>{card.name}</strong>
        <span className={`c-kind c-kind-${card.kind}`}>
          {card.kind === "keep" ? "Keep" : "Discard"}
        </span>
        <p>{card.text}</p>
      </div>
      <div className="c-card-buy">
        <span className="proto-cost">{cost}</span>
        <button type="button" className="proto-btn" disabled={!affordable}>
          Buy
        </button>
      </div>
    </article>
  );
}
