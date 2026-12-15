import type { GameView, MonsterView, Snapshot, TokyoPlace } from "@kot/protocol";
import { useEffect, useState } from "react";
import { decisionMonster, decisionsForOthers, decisionsForSeat } from "../decisions";
import {
  cardById,
  cardName,
  faceLabel,
  monsterArtUrl,
  monsterName,
  shopTypeLabel,
} from "../display";
import type { CommandBody } from "../store";
import { ActivatePanel } from "./Activate";
import { DecisionBanner, DecisionModal } from "./Decisions";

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

/** Tokyo Bay only exists while 5–6 Monsters are alive (v2-plan lock 18, ADR-0025). */
export const BAY_MIN_PLAYERS = 5;

export function bayVisible(monsters: readonly MonsterView[]): boolean {
  return monsters.filter((monster) => !monster.eliminated).length >= BAY_MIN_PLAYERS;
}

/**
 * Render-only table. The only local game-looking state is the kept-dice
 * selection; every control is enabled from `you` and `game.phase`. The Tokyo
 * region is one place with a City slot and, at 5–6 players, a Bay slot.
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

  const decisions = game.decisions;
  // One modal at a time, earliest deadline first; everyone else's Decisions
  // are non-blocking banners. The count is the Operator's own pending queue.
  const ownQueue = decisionsForSeat(decisions, you.seat);
  const otherDecisions = decisionsForOthers(decisions, you.seat);
  const activeDecision = you.canAnswerDecision ? ownQueue[0] : undefined;
  const pendingCount = ownQueue.length;
  const peekedCardIds = [...new Set(you.private.peekedCardIds)];
  const extraTurnFor = (seat: number) => game.extraTurns.find((grant) => grant.seat === seat);

  const bay = bayVisible(game.monsters);
  const cityMonster = tokyoOccupant(game, "city");
  const bayMonster = bay ? tokyoOccupant(game, "bay") : null;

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
        {game.turn.dicePenalty > 0 && (
          <p className="dice-penalty" data-testid="dice-penalty">
            Dice penalty −{game.turn.dicePenalty}
          </p>
        )}
        {pendingCount > 0 && (
          <span
            className="badge decision-badge"
            role="status"
            data-testid="decision-pending"
            data-count={pendingCount}
          >
            {pendingCount} decision{pendingCount === 1 ? "" : "s"} pending
          </span>
        )}
        <span
          className={`dot ${connected ? "is-on" : "is-off"}`}
          role="img"
          aria-label={connected ? "Connected" : "Disconnected"}
        />
      </header>

      {peekedCardIds.length > 0 && (
        <section className="peek" aria-label="Your private peek" data-testid="private-peek">
          <h2>Private peek</h2>
          <p className="decision-note">Only you can see these cards.</p>
          <ul>
            {peekedCardIds.map((cardId) => (
              <li key={cardId}>{cardName(cardId)}</li>
            ))}
          </ul>
        </section>
      )}

      {otherDecisions.map((decision) => {
        const monster = decisionMonster(game.monsters, decision.seat);
        return (
          <DecisionBanner
            key={decision.id}
            decision={decision}
            monsterName={monsterName(monster?.monsterId ?? null)}
            serverTime={snapshot.serverTime}
            now={now}
          />
        );
      })}

      <section className="table-grid">
        <section className="own-board" aria-label="Your board" data-testid="own-board">
          {ownMonster === undefined ? (
            <article className="board is-empty" aria-label="No Monster">
              <h3>Your Seat</h3>
              <p className="empty">No Monster</p>
            </article>
          ) : (
            <MonsterBoard
              monster={ownMonster}
              acting={ownMonster.seat === game.turn.seat}
              shielded={game.shields.includes(ownMonster.seat)}
              extraTurn={extraTurnFor(ownMonster.seat)}
              isYou
            />
          )}
          <ActivatePanel
            monster={ownMonster ?? null}
            monsters={game.monsters}
            dice={game.dice}
            phase={game.phase}
            canAct={
              !disabled &&
              you.isYourTurn &&
              game.phase !== "awaitingYield" &&
              decisions.length === 0
            }
            disabled={disabled}
            onCommand={onCommand}
          />
        </section>

        <section className="tokyo" aria-label="Tokyo" data-testid="tokyo-region">
          <h2>Tokyo</h2>
          <div className="tokyo-slots">
            <TokyoSlot place="city" monster={cityMonster} />
            {bay && <TokyoSlot place="bay" monster={bayMonster} />}
          </div>
        </section>

        <section className="boards" aria-label="Other Monsters" data-testid="opponent-boards">
          {game.monsters
            .filter((monster) => monster.seat !== you.seat)
            .map((monster) => (
              <MonsterBoard
                key={monster.seat}
                monster={monster}
                acting={monster.seat === game.turn.seat}
                shielded={game.shields.includes(monster.seat)}
                extraTurn={extraTurnFor(monster.seat)}
              />
            ))}
        </section>
      </section>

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

        {game.phase === "awaitingYield" &&
          (activeDecision === undefined ? (
            <p className="waiting">Waiting for the Yield decision.</p>
          ) : (
            <p className="waiting">Answer the pending decision.</p>
          ))}
      </section>

      {activeDecision !== undefined && (
        <DecisionModal
          key={activeDecision.id}
          decision={activeDecision}
          monster={ownMonster ?? null}
          monsters={game.monsters}
          dice={game.dice}
          monsterName={monsterName(ownMonster?.monsterId ?? null)}
          serverTime={snapshot.serverTime}
          now={now}
          pendingCount={pendingCount}
          disabled={disabled}
          onAnswer={(decisionId, response, answer) =>
            onCommand({
              type: "answerDecision",
              decisionId,
              response,
              ...(answer === undefined ? {} : { answer }),
            })
          }
        />
      )}
    </main>
  );
}

function tokyoOccupant(game: GameView, place: TokyoPlace): MonsterView | null {
  return game.monsters.find((monster) => monster.place === place && !monster.eliminated) ?? null;
}

function TokyoSlot({ place, monster }: { place: TokyoPlace; monster: MonsterView | null }) {
  const label = place === "city" ? "City" : "Bay";
  return (
    <article
      className={`tokyo-slot${monster === null ? " is-empty" : ""}`}
      aria-label={`${label} slot`}
      data-testid={`tokyo-${place}`}
      data-place={place}
      data-occupied={monster !== null}
    >
      <h3>{label}</h3>
      {monster === null ? (
        <p className="empty">Empty</p>
      ) : (
        <p>
          {monsterName(monster.monsterId)}{" "}
          <span className="seat-number">Seat {monster.seat + 1}</span>
        </p>
      )}
    </article>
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
  shielded?: boolean;
  extraTurn?: { seat: number; dicePenalty: number } | undefined;
  isYou?: boolean;
}

function MonsterBoard({
  monster,
  acting,
  shielded = false,
  extraTurn,
  isYou = false,
}: MonsterBoardProps) {
  const tokens = monster.tokens;
  const counters = [
    { key: "poison", label: "Poison", count: tokens.poison },
    { key: "shrink", label: "Shrink", count: tokens.shrink },
    { key: "smoke", label: "Smoke", count: tokens.smoke },
  ].filter((counter) => counter.count > 0);
  return (
    <article
      className={`board${acting ? " is-acting" : ""}${isYou ? " is-you" : ""}${
        monster.eliminated ? " is-eliminated" : ""
      }`}
      aria-label={`${monsterName(monster.monsterId)} board`}
      data-seat={monster.seat}
      data-place={monster.place}
      data-eliminated={monster.eliminated}
      data-testid={`board-${monster.seat}`}
    >
      <header>
        <h3>
          {monsterName(monster.monsterId)}{" "}
          <span className="seat-number">Seat {monster.seat + 1}</span>
        </h3>
        {acting && <span className="badge">Acting</span>}
        {isYou && <span className="badge">You</span>}
        {monster.place === "city" && <span className="badge place">CITY</span>}
        {monster.place === "bay" && <span className="badge place">BAY</span>}
        {shielded && (
          <span className="badge shield" data-testid={`shield-${monster.seat}`}>
            SHIELDED
          </span>
        )}
        {extraTurn !== undefined && (
          <span className="badge extra-turn" data-testid={`extra-turn-${monster.seat}`}>
            EXTRA TURN
          </span>
        )}
      </header>
      <MonsterArt monsterId={monster.monsterId} />
      <p>
        Life {monster.life}/{monster.maxLife}
      </p>
      <p>Victory Points {monster.vp}</p>
      <p>Energy {monster.energy}</p>
      {counters.length > 0 && (
        <ul className="tokens" aria-label="Tokens" data-testid={`tokens-${monster.seat}`}>
          {counters.map((counter) => (
            <li key={counter.key} data-token={counter.key}>
              {counter.label} {counter.count}
            </li>
          ))}
        </ul>
      )}
      {monster.mimic !== null && (
        <p className="mimic" data-testid={`mimic-${monster.seat}`}>
          Mimicking {cardName(monster.mimic.cardId)}{" "}
          <span className="seat-number">from Seat {monster.mimic.seat + 1}</span>
        </p>
      )}
      {extraTurn !== undefined && (
        <p className="decision-note">
          Extra turn queued
          {extraTurn.dicePenalty > 0 ? ` (−${extraTurn.dicePenalty} dice)` : ""}.
        </p>
      )}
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
