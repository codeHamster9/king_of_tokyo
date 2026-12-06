import type {
  ChoiceDecisionPayload,
  Decision,
  DecisionAnswer,
  DecisionResponse,
  Face,
  MimicDecision,
  MonsterView,
} from "@kot/protocol";
import { useEffect, useMemo, useState } from "react";
import { defaultResponseLabel, hasJets, placeLabel, responseLabel } from "../decisions";
import { cardName, choiceNeedsFace, faceLabel, monsterName } from "../display";

/**
 * Whole seconds left, derived from the server's clock: the offset between
 * `serverTime` and this browser's clock is captured once per Snapshot, so a
 * skewed local clock cannot shorten or lengthen the visible countdown.
 */
export function useCountdown(deadline: string, serverTime: string, now: () => number): number {
  const offset = useMemo(() => Date.parse(serverTime) - now(), [serverTime, now]);
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.ceil((Date.parse(deadline) - (now() + offset)) / 1000)),
  );

  useEffect(() => {
    const tick = (): void => {
      setSeconds(Math.max(0, Math.ceil((Date.parse(deadline) - (now() + offset)) / 1000)));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadline, offset, now]);

  return seconds;
}

export interface DecisionModalProps {
  decision: Decision;
  monster: MonsterView | null;
  monsters: readonly MonsterView[];
  dice: readonly Face[];
  monsterName: string;
  serverTime: string;
  now: () => number;
  /** How many more Decisions wait behind this one. */
  pendingCount: number;
  disabled: boolean;
  onAnswer: (decisionId: string, response: DecisionResponse, answer?: DecisionAnswer) => void;
}

/**
 * Only the Decision's Seat sees this modal. It cannot be dismissed, only
 * answered; the server's clock decides what happens if nobody answers. The
 * shell is generic, and each kind supplies its own copy and answer payload.
 */
export function DecisionModal(props: DecisionModalProps) {
  const {
    decision,
    monster,
    monsters,
    dice,
    monsterName: ownerName,
    serverTime,
    now,
    pendingCount,
    disabled,
    onAnswer,
  } = props;
  const seconds = useCountdown(decision.deadline, serverTime, now);
  const fallback = defaultResponseLabel(decision);
  const [answer, setAnswer] = useState<DecisionAnswer | undefined>(undefined);
  const [ready, setReady] = useState(true);

  return (
    <div className="modal-backdrop">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="decision-title"
        data-testid="decision-modal"
        data-kind={decision.kind}
      >
        <h2 id="decision-title">{decisionTitle(decision)}</h2>
        {decision.kind === "yield" && (
          <YieldBody decision={decision} monster={monster} monsterName={ownerName} />
        )}
        {decision.kind === "choice" && (
          <ChoiceBody
            payload={decision.payload}
            owner={monster}
            monsters={monsters}
            dice={dice}
            onAnswer={setAnswer}
            onReady={setReady}
          />
        )}
        {decision.kind === "mimic" && (
          <MimicBody
            decision={decision}
            owner={monster}
            monsters={monsters}
            onAnswer={setAnswer}
            onReady={setReady}
          />
        )}
        {decision.kind === "extraTurn" && <ExtraTurnBody decision={decision} monsters={monsters} />}
        <p className="decision-clock">
          <span role="timer">{seconds}s</span> left to decide.
        </p>
        {fallback !== null && (
          <p className="decision-note" data-testid="decision-default">
            If you do not answer, this defaults to {fallback}.
          </p>
        )}
        {pendingCount > 1 && (
          <p className="decision-queue" data-testid="decision-queue">
            {pendingCount - 1} more decision{pendingCount - 1 === 1 ? "" : "s"} waiting.
          </p>
        )}
        <div className="modal-actions">
          {decision.responses.map((response) => (
            <button
              key={response}
              type="button"
              data-response={response}
              disabled={disabled || (response === "accept" && !ready)}
              onClick={() =>
                onAnswer(decision.id, response, response === "accept" ? answer : undefined)
              }
            >
              {responseLabel(response)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function decisionTitle(decision: Decision): string {
  switch (decision.kind) {
    case "yield":
      return "Yield Tokyo?";
    case "choice":
      return choiceTitle(decision.payload);
    case "mimic":
      return "Copy a Keep with Mimic?";
    case "extraTurn":
      return "Take an extra turn?";
  }
}

function choiceTitle(payload: ChoiceDecisionPayload): string {
  switch (payload.choice) {
    case "targetMonster":
      return "Choose a Monster";
    case "targetKeep":
      return "Choose a Keep card";
    case "targetDie":
      return "Choose a die";
    case "payEnergy":
      return "Pay Energy?";
    case "peekDeck":
      return "Peek at the deck?";
    case "buyRevealed":
      return "Buy the revealed card?";
    case "discardKeep":
      return "Discard Keep cards?";
    case "confirm":
      return `Use ${cardName(payload.cardId)}?`;
  }
}

function YieldBody({
  decision,
  monster,
  monsterName,
}: {
  decision: Extract<Decision, { kind: "yield" }>;
  monster: MonsterView | null;
  monsterName: string;
}) {
  const { attack, wounds, place } = decision.payload;
  const life = monster?.life ?? 0;
  const maxLife = monster?.maxLife ?? 0;
  const placeText = placeLabel(place);
  const jets = hasJets(monster?.keeps ?? []);

  return (
    <>
      <p>
        {monsterName} was wounded in {placeText}.
      </p>
      <p>
        Attack {attack}, Wounds taken {wounds}. Life remaining: {life}/{maxLife}.
      </p>
      {jets && (
        <p className="decision-note">
          Jets defers this Wound until you answer: leave to take none, stay to take it.
        </p>
      )}
      <p>Leave: you leave {placeText}; the attacker enters.</p>
    </>
  );
}

interface ChoiceBodyProps {
  payload: ChoiceDecisionPayload;
  owner: MonsterView | null;
  monsters: readonly MonsterView[];
  dice: readonly Face[];
  onAnswer: (answer: DecisionAnswer | undefined) => void;
  onReady: (ready: boolean) => void;
}

/**
 * A choice pause asks for one target, die, Keep, payment, or confirmation. The
 * public options come from the server; the body only labels them and builds the
 * matching `DecisionAnswer` field. `onReady` blocks Accept until a target that
 * the engine will accept has been picked.
 */
function ChoiceBody({ payload, owner, monsters, dice, onAnswer, onReady }: ChoiceBodyProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [face, setFace] = useState<Face | undefined>(undefined);
  const [buyTop, setBuyTop] = useState(false);
  const needsFace =
    payload.choice === "targetDie" && choiceNeedsFace(payload.cardId, payload.triggerIndex);
  const source = monsters.find((monster) => monster.seat === payload.source);

  const pick = (option: string): void => {
    if (payload.choice === "discardKeep") {
      setSelected((previous) =>
        previous.includes(option)
          ? previous.filter((candidate) => candidate !== option)
          : [...previous, option],
      );
      return;
    }
    setSelected([option]);
  };

  // Keep the parent's Accept button in step with this body's selection.
  useEffect(() => {
    onAnswer(choiceAnswer(payload, selected, face, buyTop));
    onReady(choiceReady(payload, selected, face, needsFace));
  }, [payload, selected, face, buyTop, needsFace, onAnswer, onReady]);

  return (
    <>
      <p>
        {cardName(payload.cardId)} triggered on {eventLabel(payload.event)}.
      </p>
      {source !== undefined && (
        <p className="decision-note">
          Source: {monsterName(source.monsterId)} (Seat {source.seat + 1}).
        </p>
      )}
      <p>{choicePrompt(payload)}</p>
      {payload.choice === "peekDeck" && (
        <label className="decision-option">
          <input
            type="checkbox"
            checked={buyTop}
            onChange={(event) => setBuyTop(event.target.checked)}
          />
          Buy the revealed card
        </label>
      )}
      {payload.choice === "confirm" ? null : (
        <ul className="decision-options" aria-label="Options">
          {payload.options.map((option) => {
            const pressed = selected.includes(option);
            return (
              <li key={option}>
                <button
                  type="button"
                  className={`decision-option${pressed ? " is-selected" : ""}`}
                  aria-pressed={pressed}
                  onClick={() => pick(option)}
                >
                  {optionLabel(payload, option, monsters, dice)}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {needsFace && (
        <div className="decision-faces">
          <p className="decision-note">New face</p>
          {(["1", "2", "3", "heart", "energy", "smash"] as const).map((candidate) => (
            <button
              key={candidate}
              type="button"
              aria-pressed={face === candidate}
              onClick={() => setFace(candidate)}
            >
              {faceLabel(candidate)}
            </button>
          ))}
        </div>
      )}
      {payload.choice === "buyRevealed" && owner !== null && (
        <p className="decision-note">Energy: {owner.energy}. The server prices the card.</p>
      )}
    </>
  );
}

function choiceAnswer(
  payload: ChoiceDecisionPayload,
  selected: readonly string[],
  face: Face | undefined,
  buyTop: boolean,
): DecisionAnswer | undefined {
  const first = selected[0];
  switch (payload.choice) {
    case "targetMonster":
      return first === undefined ? undefined : { seat: Number(first) };
    case "targetDie":
      return first === undefined
        ? undefined
        : { dieIndex: Number(first), ...(face === undefined ? {} : { face }) };
    case "targetKeep":
      return first === undefined ? undefined : { cardIds: [first] };
    case "discardKeep":
      return selected.length === 0 ? undefined : { cardIds: [...selected] };
    case "payEnergy":
      return first === undefined ? undefined : { amount: Number(first) };
    case "buyRevealed":
      return first === undefined ? undefined : { cardId: first };
    case "peekDeck":
      return buyTop ? { buy: true } : undefined;
    case "confirm":
      return undefined;
  }
}

function choiceReady(
  payload: ChoiceDecisionPayload,
  selected: readonly string[],
  face: Face | undefined,
  needsFace: boolean,
): boolean {
  switch (payload.choice) {
    case "targetMonster":
    case "targetDie":
    case "targetKeep":
    case "buyRevealed":
      return selected.length > 0 && (!needsFace || face !== undefined);
    case "payEnergy":
      return payload.options.length === 0 || selected.length > 0;
    case "discardKeep":
      return selected.length > 0;
    case "peekDeck":
    case "confirm":
      return true;
  }
}

function choicePrompt(payload: ChoiceDecisionPayload): string {
  switch (payload.choice) {
    case "targetMonster":
      return "Choose another Monster.";
    case "targetKeep":
      return "Choose one of your Keep cards.";
    case "targetDie":
      return "Choose one of your dice.";
    case "payEnergy":
      return "Choose how much Energy to pay.";
    case "peekDeck":
      return "Look at the top card of the deck; you may buy it.";
    case "buyRevealed":
      return "Choose the revealed card to buy.";
    case "discardKeep":
      return "Choose any Keep cards to discard for their purchase price.";
    case "confirm":
      return "Use this card's effect?";
  }
}

function optionLabel(
  payload: ChoiceDecisionPayload,
  option: string,
  monsters: readonly MonsterView[],
  dice: readonly Face[],
): string {
  switch (payload.choice) {
    case "targetMonster": {
      const seat = Number(option);
      const monster = monsters.find((candidate) => candidate.seat === seat);
      return `${monsterName(monster?.monsterId ?? null)} (Seat ${seat + 1})`;
    }
    case "targetKeep":
    case "discardKeep":
    case "buyRevealed":
      return cardName(option);
    case "targetDie": {
      const index = Number(option);
      const die = dice[index];
      return die === undefined ? `Die ${index + 1}` : `Die ${index + 1}: ${faceLabel(die)}`;
    }
    case "payEnergy":
      return `${option} Energy`;
    case "peekDeck":
    case "confirm":
      return option;
  }
}

function MimicBody({
  decision,
  owner,
  monsters,
  onAnswer,
  onReady,
}: {
  decision: MimicDecision;
  owner: MonsterView | null;
  monsters: readonly MonsterView[];
  onAnswer: (answer: DecisionAnswer | undefined) => void;
  onReady: (ready: boolean) => void;
}) {
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const { cost, options } = decision.payload;
  const affordable = owner === null || owner.energy >= cost;

  useEffect(() => {
    onAnswer(selected === undefined ? undefined : { cardId: selected });
    onReady(selected !== undefined && affordable);
  }, [selected, affordable, onAnswer, onReady]);

  return (
    <>
      <p>
        Choose a Keep another Monster owns. The copy stays until its owner leaves play.
        {cost > 0 ? ` Moving the token costs ${cost} Energy.` : ""}
      </p>
      {owner !== null && cost > 0 && (
        <p className="decision-note">
          Energy: {owner.energy}. {owner.energy < cost ? "Not enough Energy to move it." : ""}
        </p>
      )}
      <ul className="decision-options" aria-label="Options">
        {options.map((cardId) => {
          const pressed = selected === cardId;
          const heldBy = monsters.filter((monster) => monster.keeps.includes(cardId));
          return (
            <li key={cardId}>
              <button
                type="button"
                className={`decision-option${pressed ? " is-selected" : ""}`}
                aria-pressed={pressed}
                onClick={() => setSelected(cardId)}
              >
                {cardName(cardId)}
                {heldBy.length > 0 && (
                  <span className="seat-number">
                    {" "}
                    {heldBy.map((monster) => monsterName(monster.monsterId)).join(", ")}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function ExtraTurnBody({
  decision,
  monsters,
}: {
  decision: Extract<Decision, { kind: "extraTurn" }>;
  monsters: readonly MonsterView[];
}) {
  const source = monsters.find((monster) => monster.seat === decision.payload.source);
  const penalty = decision.payload.dicePenalty;
  return (
    <>
      <p>
        {cardName(decision.payload.cardId)} offers another turn
        {source === undefined ? "" : ` after ${monsterName(source.monsterId)}'s action`}.
      </p>
      <p className="decision-note">
        {penalty > 0
          ? `The extra turn throws ${penalty} fewer ${penalty === 1 ? "die" : "dice"}.`
          : "The extra turn throws your full dice pool."}
      </p>
    </>
  );
}

function eventLabel(event: ChoiceDecisionPayload["event"]): string {
  switch (event) {
    case "energyGain":
      return "an Energy gain";
    case "endOfTurn":
      return "the end of your turn";
    case "startOfTurn":
      return "the start of your turn";
    case "otherRoll":
      return "another Monster's roll";
    default:
      return event;
  }
}

export interface DecisionBannerProps {
  decision: Decision;
  monsterName: string;
  serverTime: string;
  now: () => number;
}

/** Everyone else watches the same deadline without controls. */
export function DecisionBanner({ decision, monsterName, serverTime, now }: DecisionBannerProps) {
  const seconds = useCountdown(decision.deadline, serverTime, now);
  return (
    <p
      className="yield-banner"
      role="status"
      data-testid="decision-banner"
      data-kind={decision.kind}
    >
      {bannerText(decision, monsterName)} <span role="timer">{seconds}s</span>
    </p>
  );
}

function bannerText(decision: Decision, monsterName: string): string {
  switch (decision.kind) {
    case "yield":
      return `${monsterName} is deciding whether to leave ${placeLabel(decision.payload.place)}.`;
    case "choice":
      return `${monsterName} is deciding how to use ${cardName(decision.payload.cardId)}.`;
    case "mimic":
      return `${monsterName} is choosing a Keep to copy with Mimic.`;
    case "extraTurn":
      return `${monsterName} is deciding whether to take an extra turn.`;
  }
}
