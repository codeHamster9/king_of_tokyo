/**
 * THROWAWAY PROTOTYPE SWITCHER — fixed bottom bar to flip table variants.
 * Only mounted from the dev-only /prototype/table route.
 */

export interface SwitcherVariant {
  readonly key: string;
  readonly name: string;
}

export interface PrototypeSwitcherProps {
  variants: readonly SwitcherVariant[];
  current: string;
  onChange: (key: string) => void;
}

export function PrototypeSwitcher({ variants, current, onChange }: PrototypeSwitcherProps) {
  const index = Math.max(
    0,
    variants.findIndex((variant) => variant.key === current),
  );
  const active = variants[index];
  if (active === undefined) {
    return null;
  }

  const step = (delta: number): void => {
    const next = variants[(index + delta + variants.length) % variants.length];
    if (next !== undefined) {
      onChange(next.key);
    }
  };

  return (
    <fieldset className="proto-switcher" aria-label="Prototype variant switcher">
      <button
        type="button"
        className="proto-switcher-arrow"
        aria-label="Previous variant"
        onClick={() => step(-1)}
      >
        ←
      </button>
      <div className="proto-switcher-label">
        <span className="proto-switcher-tag">PROTOTYPE</span>
        <span>
          {active.key} · {active.name}
        </span>
      </div>
      <button
        type="button"
        className="proto-switcher-arrow"
        aria-label="Next variant"
        onClick={() => step(1)}
      >
        →
      </button>
      <span className="proto-switcher-hint">← →</span>
    </fieldset>
  );
}
