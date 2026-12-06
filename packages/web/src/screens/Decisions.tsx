import type { Decision, DecisionResponse, MonsterView } from "@kot/protocol";
import { useEffect, useMemo, useState } from "react";
import { defaultResponseLabel, hasJets, placeLabel, responseLabel } from "../decisions";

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
  monsterName: string;
  serverTime: string;
  now: () => number;
  /** How many more Decisions wait behind this one. */
  pendingCount: number;
  disabled: boolean;
  onAnswer: (decisionId: string, response: DecisionResponse) => void;
}

/**
 * Only the Decision's Seat sees this modal. It cannot be dismissed, only
 * answered; the server's clock decides what happens if nobody answers. The
 * shell is generic, and each kind supplies its own copy.
 */
export function DecisionModal(props: DecisionModalProps) {
  const { decision, monster, monsterName, serverTime, now, pendingCount, disabled, onAnswer } =
    props;
  const seconds = useCountdown(decision.deadline, serverTime, now);
  const fallback = defaultResponseLabel(decision);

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
          <YieldBody
            decision={decision}
            monster={monster}
            monsterName={monsterName}
            fallback={fallback}
          />
        )}
        <p className="decision-clock">
          <span role="timer">{seconds}s</span> left to decide.
        </p>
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
              disabled={disabled}
              onClick={() => onAnswer(decision.id, response)}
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
    default:
      // v2.1 kinds are rendered by IDA-35; the v2.0 client stays generic.
      return "Decision";
  }
}

function YieldBody({
  decision,
  monster,
  monsterName,
  fallback,
}: {
  decision: Extract<Decision, { kind: "yield" }>;
  monster: MonsterView | null;
  monsterName: string;
  fallback: string | null;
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
      {fallback !== null && (
        <p className="decision-note">If you do not answer, this defaults to {fallback}.</p>
      )}
    </>
  );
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
    default:
      // v2.1 kinds are rendered by IDA-35; the v2.0 client stays generic.
      return `${monsterName} has a pending decision.`;
  }
}
