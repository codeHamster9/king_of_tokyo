import type { GameView, MonsterView, Snapshot } from "@kot/protocol";
import { useEffect, useState } from "react";
import {
  cardById,
  cardName,
  faceLabel,
  monsterArtUrl,
  monsterName,
  shopTypeLabel,
} from "../display";
import type { CommandBody } from "../store";
import { YieldBanner, YieldModal } from "./Yield";

export interface TableProps {
  snapshot: Snapshot;
  disabled?: boolean;
  connected?: boolean;
  /** The local clock; tests inject one. The countdown itself uses serverTime. */
  now?: () => number;
  onCommand: (command: CommandBody) => void;
}

const PHASE_LABELS: Record<GameView["phase"], string> = {
  awaitingRoll: "Awaiting roll",
  awaitingYield: "Awaiting yield",
  buying: "Buying",
};

/**
 * Render-only table. The only local game-looking state is the kept-dice
 * selection; every control is enabled from `you` and `game.phase`.
 */
export function Table(props: TableProps) {
  if (props.snapshot.game === null) {
    return (
      <main className="screen table">
        <p>The Game has not started.</p>
      </main>
    );
  }
  return <GameTable {...props} game={props.snapshot.game} />;
}

const EMPTY_DICE_SLOTS = ["one", "two", "three", "four", "five", "six", "seven", "eight"] as const;

interface GameTableProps extends TableProps {
  game: GameView;
}

function GameTable({
  snapshot,
  game,
  disabled = false,
  connected = true,
  now = Date.now,
  onCommand,
}: GameTableProps) {
  const { room, you } = snapshot;

  const ownMonster = game.monsters.find((monster) => monster.seat === you.seat);
  const acting = game.monsters.find((monster) => monster.seat === game.turn.seat);
  const maxThrows = game.throwsPerTurn;
  // A reset follows the Turn and throw, never the faces: a reroll that lands
  // on identical faces still starts a fresh selection.
  const diceKey = `${room.gameNumber}:${game.turn.number}:${game.turn.seat}:${game.rollsUsed}`;

  const [kept, setKept] = useState<number[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new roll clears the local kept set
  useEffect(() => {
    setKept([]);
  }, [diceKey]);

  const canKeep =
    !disabled && you.isYourTurn && game.phase === "awaitingRoll" && game.rollsUsed >= 1;
  const toThrow = game.dice.map((_, index) => index).filter((index) => !kept.includes(index));
  const shopEmpty = game.shop.every((slot) => slot === null);
  const ownEnergy = ownMonster?.energy ?? 0;
  const buyReady = !disabled && you.isYourTurn && game.phase === "buying";

  const toggleKept = (index: number): void => {
    if (!canKeep) {
      return;
    }
    setKept((previous) =>
      previous.includes(index)
        ? previous.filter((candidate) => candidate !== index)
        : [...previous, index],
    );
  };

  return (
    <main className="screen table">
      <header className="topbar">
        <p>
          Room <strong>{room.code}</strong>
        </p>
        <p>Turn {game.turn.number}</p>
        <p>{acting === undefined ? "No acting Monster" : monsterName(acting.monsterId)}</p>
        <p>{PHASE_LABELS[game.phase]}</p>
        <span
          className={`dot ${connected ? "is-on" : "is-off"}`}
          role="img"
          aria-label={connected ? "Connected" : "Disconnected"}
        />
      </header>

      {game.prompt !== null && !you.canAnswerPrompt && (
        <YieldBanner
          prompt={game.prompt}
          monsterName={monsterName(promptMonsterId(game, game.prompt.seat))}
          serverTime={snapshot.serverTime}
          now={now}
        />
      )}

      <section className="centre" aria-label="Centre">
        <section className="dice" aria-label="Dice">
          <h2>Dice</h2>
          <p>
            throw {game.rollsUsed} of {maxThrows}
          </p>
          {game.dice.length === 0 ? (
            <div className="dice-tray">
              {EMPTY_DICE_SLOTS.slice(0, game.diceCount).map((slot, index) => (
                <div
                  key={slot}
                  className="die is-empty"
                  role="img"
                  aria-label={`Empty die ${index + 1}`}
                />
              ))}
            </div>
          ) : (
            <div className="dice-tray">
              {Array.from(game.dice.entries()).map(([position, face]) => {
                const isKept = kept.includes(position);
                return (
                  <button
                    key={position}
                    type="button"
                    className={`die${isKept ? " is-kept" : ""}`}
                    aria-label={`Die ${position + 1}: ${faceLabel(face)}`}
                    aria-pressed={isKept}
                    disabled={!canKeep}
                    onClick={() => toggleKept(position)}
                  >
                    {faceLabel(face)}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <Shop game={game} energy={ownEnergy} canBuy={buyReady} onCommand={onCommand} />
      </section>

      <section className="boards" aria-label="Monsters">
        {game.monsters.map((monster) => (
          <MonsterBoard
            key={monster.seat}
            monster={monster}
            acting={monster.seat === game.turn.seat}
          />
        ))}
      </section>

      <section className="action-bar" aria-label="Actions">
        {game.phase === "awaitingRoll" &&
          (you.isYourTurn ? (
            game.rollsUsed === 0 ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onCommand({ type: "roll", reroll: [] })}
              >
                Roll
              </button>
            ) : (
              <>
                {game.rollsUsed < maxThrows && (
                  <button
                    type="button"
                    disabled={disabled || toThrow.length === 0}
                    onClick={() => onCommand({ type: "roll", reroll: toThrow })}
                  >
                    Reroll
                  </button>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onCommand({ type: "commitRoll" })}
                >
                  Commit
                </button>
              </>
            )
          ) : (
            <p className="waiting">Waiting for {actorName(acting)} to act.</p>
          ))}

        {game.phase === "buying" &&
          (you.isYourTurn ? (
            <>
              <button
                type="button"
                disabled={!buyReady || ownEnergy < 2 || shopEmpty}
                onClick={() => onCommand({ type: "sweep" })}
              >
                Sweep
              </button>
              <button
                type="button"
                disabled={!buyReady}
                onClick={() => onCommand({ type: "endTurn" })}
              >
                End Turn
              </button>
            </>
          ) : (
            <p className="waiting">Waiting for {actorName(acting)} to buy.</p>
          ))}

        {game.phase === "awaitingYield" && !you.canAnswerPrompt && (
          <p className="waiting">Waiting for the Yield decision.</p>
        )}
      </section>

      {game.prompt !== null && you.canAnswerPrompt && (
        <YieldModal
          prompt={game.prompt}
          monsterName={monsterName(ownMonster?.monsterId ?? null)}
          life={ownMonster?.life ?? 0}
          maxLife={ownMonster?.maxLife ?? 0}
          serverTime={snapshot.serverTime}
          now={now}
          disabled={disabled}
          onAnswer={(promptId, choice) => onCommand({ type: "answerPrompt", promptId, choice })}
        />
      )}
    </main>
  );
}

interface ShopProps {
  game: GameView;
  energy: number;
  canBuy: boolean;
  onCommand: (command: CommandBody) => void;
}

function Shop({ game, energy, canBuy, onCommand }: ShopProps) {
  return (
    <section className="shop" aria-label="Shop">
      <h2>Shop</h2>
      <div className="shop-slots">
        {Array.from(game.shop.entries()).map(([position, cardId]) => {
          const card = cardById(cardId);
          if (card === null || card === undefined) {
            return (
              <article
                key={position}
                className="shop-slot is-sold-out"
                aria-label={`Shop slot ${position + 1}`}
              >
                <p>Sold out</p>
              </article>
            );
          }
          // The server prices the slot for the acting Seat; null is sold out.
          const cost = game.shopCosts[position] ?? 0;
          return (
            <article key={position} className="shop-slot" aria-label={`Shop slot ${position + 1}`}>
              <h3>{card.name}</h3>
              <p>Cost: {cost} Energy</p>
              <p>{shopTypeLabel(card)}</p>
              <button
                type="button"
                aria-label={`Buy slot ${position + 1}`}
                disabled={!canBuy || energy < cost}
                onClick={() => onCommand({ type: "buy", slot: position as 0 | 1 | 2 })}
              >
                Buy
              </button>
            </article>
          );
        })}
      </div>
      <p>Deck: {game.deckCount}</p>
      <p>Discard: {game.discard.length}</p>
    </section>
  );
}

interface MonsterBoardProps {
  monster: MonsterView;
  acting: boolean;
}

function MonsterBoard({ monster, acting }: MonsterBoardProps) {
  return (
    <article
      className={`board${acting ? " is-acting" : ""}`}
      aria-label={`${monsterName(monster.monsterId)} board`}
    >
      <header>
        <h3>
          {monsterName(monster.monsterId)}{" "}
          <span className="seat-number">Seat {monster.seat + 1}</span>
        </h3>
        {acting && <span className="badge">Acting</span>}
        {monster.place === "city" && <span className="badge place">CITY</span>}
        {monster.place === "bay" && <span className="badge place">BAY</span>}
      </header>
      <MonsterArt monsterId={monster.monsterId} />
      <p>
        Life {monster.life}/{monster.maxLife}
      </p>
      <p>Victory Points {monster.vp}</p>
      <p>Energy {monster.energy}</p>
      {monster.eliminated && <p className="eliminated">Eliminated</p>}
      {monster.keeps.length === 0 ? (
        <p>No Keep cards</p>
      ) : (
        <ul aria-label="Keep cards">
          {Array.from(monster.keeps.entries()).map(([position, cardId]) => (
            <li key={`${cardId}-${position}`}>{cardName(cardId)}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** The name sits next to the art, so the image is decorative. */
function MonsterArt({ monsterId }: { monsterId: string | null }) {
  const src = monsterArtUrl(monsterId);
  return src === null ? null : <img className="monster-art" src={src} alt="" />;
}

function actorName(acting: MonsterView | undefined): string {
  return acting === undefined ? "the next Seat" : monsterName(acting.monsterId);
}

function promptMonsterId(game: GameView, seat: number): string | null {
  return game.monsters.find((monster) => monster.seat === seat)?.monsterId ?? null;
}
