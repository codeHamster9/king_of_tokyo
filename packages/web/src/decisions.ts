import type { Decision, DecisionResponse, MonsterView, TokyoPlace } from "@kot/protocol";

/**
 * A Decision's responses are server-authored and ordered; the client never
 * invents a legal answer. Yield answers stay/leave; v2.1 optional pauses answer
 * accept/pass (ADR-0023, ADR-0026).
 */
export function responseLabel(response: DecisionResponse | string): string {
  switch (response) {
    case "stay":
      return "Stay";
    case "leave":
      return "Leave";
    case "accept":
      return "Accept";
    case "pass":
      return "Pass";
    default:
      return response;
  }
}

export function placeLabel(place: TokyoPlace): string {
  return place === "city" ? "Tokyo City" : "Tokyo Bay";
}

/**
 * One modal at a time, earliest deadline first. Ties fall back to the Decision
 * id so a Snapshot rebuild cannot reorder the queue between renders.
 */
export function sortByDeadline(decisions: readonly Decision[]): Decision[] {
  return [...decisions].sort((left, right) => {
    const byDeadline = Date.parse(left.deadline) - Date.parse(right.deadline);
    return byDeadline !== 0 ? byDeadline : left.id.localeCompare(right.id);
  });
}

export function decisionsForSeat(decisions: readonly Decision[], seat: number): Decision[] {
  return sortByDeadline(decisions.filter((decision) => decision.seat === seat));
}

export function decisionsForOthers(decisions: readonly Decision[], seat: number): Decision[] {
  return sortByDeadline(decisions.filter((decision) => decision.seat !== seat));
}

/**
 * Jets defers the Wound until its owner answers, so a defender holding it sees
 * the conditional copy: leaving waives the Wound, staying takes it.
 *
 * The id is a display-only lookup, exactly like card names and art: the engine
 * owns the `noYieldDamage` rule and the Snapshot already carries the payload
 * (`wounds`). No legality or scoring decision reads this fact, so it does not
 * need its own wire field.
 */
export function hasJets(keeps: readonly string[]): boolean {
  return keeps.includes("card.jets");
}

export function decisionMonster(
  monsters: readonly MonsterView[],
  seat: number,
): MonsterView | null {
  return monsters.find((monster) => monster.seat === seat) ?? null;
}

/**
 * The default answer a Decision applies if the clock runs out. The server owns
 * the timer and the outcome; the client only labels it. `pass` is the optional
 * reaction default, `stay` the mandatory Yield default (ADR-0005, ADR-0023).
 */
export function defaultResponseLabel(decision: Decision): string | null {
  if (decision.responses.includes("pass" as DecisionResponse)) {
    return "Pass";
  }
  if (decision.kind === "yield" && decision.responses.includes("stay")) {
    return "Stay";
  }
  return null;
}
