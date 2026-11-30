import type { PromptView } from "@kot/protocol";
import { useEffect, useMemo, useState } from "react";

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

export interface YieldPromptProps {
  prompt: PromptView;
  monsterName: string;
  life: number;
  maxLife: number;
  serverTime: string;
  now: () => number;
  disabled: boolean;
  onAnswer: (promptId: string, choice: "stay" | "leave") => void;
}

/** Only the defender sees this modal; it cannot be dismissed, only answered. */
export function YieldModal({
  prompt,
  monsterName,
  life,
  maxLife,
  serverTime,
  now,
  disabled,
  onAnswer,
}: YieldPromptProps) {
  const seconds = useCountdown(prompt.deadline, serverTime, now);

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="yield-title">
        <h2 id="yield-title">Yield Tokyo?</h2>
        <p>
          {monsterName} was wounded in Tokyo. Attack {prompt.attack}, Wounds taken {prompt.wounds}.
          Life remaining: {life}/{maxLife}.
        </p>
        <p>
          <span role="timer">{seconds}s</span> left to decide.
        </p>
        <p>Leave: you leave Tokyo; the attacker enters.</p>
        <div className="modal-actions">
          <button type="button" disabled={disabled} onClick={() => onAnswer(prompt.id, "stay")}>
            Stay
          </button>
          <button type="button" disabled={disabled} onClick={() => onAnswer(prompt.id, "leave")}>
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}

/** Everyone else watches the same deadline without controls. */
export function YieldBanner({
  prompt,
  monsterName,
  serverTime,
  now,
}: Pick<YieldPromptProps, "prompt" | "monsterName" | "serverTime" | "now">) {
  const seconds = useCountdown(prompt.deadline, serverTime, now);
  return (
    <p className="yield-banner" role="status">
      {monsterName} is deciding whether to leave Tokyo <span role="timer">{seconds}s</span>
    </p>
  );
}
