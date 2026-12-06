import type { ChoiceKind, Face, GameView, MonsterView } from "@kot/protocol";
import { useState } from "react";
import { type CardDefinition, cardById, cardName, faceLabel, monsterName } from "../display";
import type { CommandBody } from "../store";

type ActivatedEffect = Extract<CardDefinition["effects"][number], { type: "activated" }>;

type ActivateCommand = Extract<CommandBody, { type: "activate" }>;

interface Activation {
  readonly cardId: string;
  readonly name: string;
  readonly timing: "anyTime" | "buying";
  readonly cost: number;
  readonly choice?: ChoiceKind;
  readonly anyResult: boolean;
  readonly healOther: boolean;
  readonly buyRevealed: boolean;
  readonly parasitic: boolean;
}

/** Read the display-only Content pack for the shape of a Keep's activation. */
function activationFor(cardId: string): Activation | null {
  const card = cardById(cardId);
  if (card === undefined) {
    return null;
  }
  const parasitic = card.effects.some(
    (effect) => effect.type === "special" && effect.special === "parasiticTentacles",
  );
  const activated = card.effects.find(
    (effect): effect is ActivatedEffect => effect.type === "activated",
  );
  if (!parasitic && activated === undefined) {
    return null;
  }
  const choice = activated !== undefined && "choice" in activated ? activated.choice : undefined;
  const cost = activated !== undefined && "cost" in activated ? (activated.cost?.energy ?? 0) : 0;
  return {
    cardId,
    name: card.name,
    timing: activated?.timing ?? "buying",
    cost,
    ...(choice === undefined ? {} : { choice: choice.kind }),
    anyResult:
      activated?.effects.some((effect) => effect.type === "changeDie" && effect.anyResult) ?? false,
    healOther: activated?.effects.some((effect) => effect.type === "healOther") ?? false,
    buyRevealed: activated?.effects.some((effect) => effect.type === "buyRevealed") ?? false,
    parasitic,
  };
}

export interface ActivatePanelProps {
  monster: MonsterView | null;
  monsters: readonly MonsterView[];
  dice: readonly Face[];
  phase: GameView["phase"];
  /** Your Turn, no open Decision, and the table is not pending a Command. */
  canAct: boolean;
  disabled?: boolean;
  onCommand: (command: ActivateCommand) => void;
}

/**
 * Activate controls for the nine activated Keeps. The panel is rendered only
 * for the owner's turn and the card's timing; fields match the ability's shape
 * (target, die, amount, Keep, or buy), and the engine re-checks every value.
 */
export function ActivatePanel({
  monster,
  monsters,
  dice,
  phase,
  canAct,
  disabled = false,
  onCommand,
}: ActivatePanelProps) {
  if (!canAct || monster === null) {
    return null;
  }
  const activations = monster.keeps
    .map((cardId) => activationFor(cardId))
    .filter((activation): activation is Activation => activation !== null)
    .filter((activation) => activation.timing === "anyTime" || phase === "buying");
  if (activations.length === 0) {
    return null;
  }
  return (
    <section className="activations" aria-label="Activated cards" data-testid="activations">
      <h3>Activated cards</h3>
      {activations.map((activation) => (
        <ActivateCard
          key={activation.cardId}
          activation={activation}
          monsters={monsters}
          ownSeat={monster.seat}
          energy={monster.energy}
          dice={dice}
          disabled={disabled}
          onCommand={onCommand}
        />
      ))}
    </section>
  );
}

interface ActivateCardProps {
  activation: Activation;
  monsters: readonly MonsterView[];
  ownSeat: number;
  energy: number;
  dice: readonly Face[];
  disabled: boolean;
  onCommand: (command: ActivateCommand) => void;
}

function ActivateCard({
  activation,
  monsters,
  ownSeat,
  energy,
  dice,
  disabled,
  onCommand,
}: ActivateCardProps) {
  const others = monsters.filter((monster) => !monster.eliminated && monster.seat !== ownSeat);
  const [targetSeat, setTargetSeat] = useState<string>(String(others[0]?.seat ?? ""));
  const [dieIndex, setDieIndex] = useState<string>("0");
  const [face, setFace] = useState<Face>("1");
  const [amount, setAmount] = useState<string>("1");
  const [buy, setBuy] = useState(false);
  const target = others.find((monster) => String(monster.seat) === targetSeat);
  const keepCardId = target?.keeps[0] ?? "";
  const [keep, setKeep] = useState<string>(keepCardId);
  const selectedKeep = target?.keeps.includes(keep) === true ? keep : keepCardId;
  const affordable = energy >= activation.cost;

  const ready =
    affordable &&
    (!activation.parasitic || target !== undefined) &&
    (!activation.parasitic || selectedKeep !== "") &&
    (!activation.healOther || Number(amount) >= 1) &&
    (activation.choice !== "targetDie" || dice.length > 0);

  return (
    <div className="activation" data-card={activation.cardId}>
      <p>
        <strong>{activation.name}</strong>
        {activation.cost > 0 ? ` — ${activation.cost} Energy` : ""}
      </p>
      {activation.choice === "targetMonster" && (
        <label>
          Target
          <select
            aria-label={`${activation.name} target`}
            value={targetSeat}
            onChange={(event) => setTargetSeat(event.target.value)}
          >
            {others.map((monster) => (
              <option key={monster.seat} value={monster.seat}>
                {monsterName(monster.monsterId)} (Seat {monster.seat + 1})
              </option>
            ))}
          </select>
        </label>
      )}
      {activation.healOther && (
        <label>
          Life to heal
          <input
            aria-label={`${activation.name} amount`}
            type="number"
            min={1}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
      )}
      {activation.choice === "targetDie" && (
        <label>
          Die
          <select
            aria-label={`${activation.name} die`}
            value={dieIndex}
            onChange={(event) => setDieIndex(event.target.value)}
          >
            {Array.from(dice.entries()).map(([position, faceValue]) => (
              <option key={position} value={position}>
                Die {position + 1}: {faceLabel(faceValue)}
              </option>
            ))}
          </select>
        </label>
      )}
      {activation.choice === "targetDie" && activation.anyResult && (
        <label>
          New face
          <select
            aria-label={`${activation.name} face`}
            value={face}
            onChange={(event) => setFace(event.target.value as Face)}
          >
            {(["1", "2", "3", "heart", "energy", "smash"] as const).map((value) => (
              <option key={value} value={value}>
                {faceLabel(value)}
              </option>
            ))}
          </select>
        </label>
      )}
      {activation.buyRevealed && (
        <label>
          <input
            aria-label={`${activation.name} buy`}
            type="checkbox"
            checked={buy}
            onChange={(event) => setBuy(event.target.checked)}
          />
          Buy the peeked card
        </label>
      )}
      {activation.parasitic && (
        <>
          <label>
            From
            <select
              aria-label={`${activation.name} target`}
              value={targetSeat}
              onChange={(event) => {
                setTargetSeat(event.target.value);
                const next = others.find((monster) => String(monster.seat) === event.target.value);
                setKeep(next?.keeps[0] ?? "");
              }}
            >
              {others.map((monster) => (
                <option key={monster.seat} value={monster.seat}>
                  {monsterName(monster.monsterId)} (Seat {monster.seat + 1})
                </option>
              ))}
            </select>
          </label>
          <label>
            Keep
            <select
              aria-label={`${activation.name} keep`}
              value={selectedKeep}
              onChange={(event) => setKeep(event.target.value)}
            >
              {(target?.keeps ?? []).map((cardId) => (
                <option key={cardId} value={cardId}>
                  {cardName(cardId)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <button
        type="button"
        disabled={disabled || !ready}
        onClick={() =>
          onCommand({
            type: "activate",
            cardId: activation.cardId,
            ...(activation.choice === "targetMonster" || activation.parasitic
              ? { targetSeat: Number(targetSeat) }
              : {}),
            ...(activation.healOther ? { amount: Number(amount) } : {}),
            ...(activation.choice === "targetDie" ? { dieIndex: Number(dieIndex) } : {}),
            ...(activation.choice === "targetDie" && activation.anyResult ? { face } : {}),
            ...(activation.buyRevealed ? { buy } : {}),
            ...(activation.parasitic ? { keepCardId: selectedKeep } : {}),
          })
        }
      >
        Activate {activation.name}
      </button>
    </div>
  );
}
