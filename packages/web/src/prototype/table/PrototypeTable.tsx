import { useCallback, useEffect, useState } from "react";
import { prototypeGame, prototypeGameSix } from "./data";
import { PrototypeSwitcher } from "./PrototypeSwitcher";
import { VARIANT_A_NAME, VariantA } from "./VariantA";
import { VARIANT_B_NAME, VariantB } from "./VariantB";
import { VARIANT_C_NAME, VariantC } from "./VariantC";
import { VARIANT_D_NAME, VariantD } from "./VariantD";
import { VARIANT_E_NAME, VariantE } from "./VariantE";
import "./PrototypeTable.css";

/**
 * THROWAWAY PROTOTYPE — dev-only UI route `/prototype/table`.
 *
 * Question: what should the v3 ink & halftone table look like, for two
 * Monsters and for six?
 * Five variations of the same fake state (no socket, no Snapshot, no
 * Commands), switchable via `?variant=A|B|C|D|E`:
 *   A — A's Table + Mat with 2 Monsters
 *   B — Splash Page comic cover with 2 Monsters
 *   C — Noir Ink Zine with 2 Monsters
 *   D — chosen revised 6P layout: left players, right active player + actions, shared bottom dice + Shop
 *   E — C's Noir Ink Zine with 6 Monsters (City + Bay)
 */

const VARIANTS = [
  { key: "A", name: VARIANT_A_NAME },
  { key: "B", name: VARIANT_B_NAME },
  { key: "C", name: VARIANT_C_NAME },
  { key: "D", name: VARIANT_D_NAME },
  { key: "E", name: VARIANT_E_NAME },
] as const;

type VariantKey = (typeof VARIANTS)[number]["key"];

function isVariantKey(raw: string | null): raw is VariantKey {
  return VARIANTS.some((variant) => variant.key === raw);
}

function readVariant(): VariantKey {
  const raw = new URLSearchParams(window.location.search).get("variant")?.toUpperCase() ?? null;
  return isVariantKey(raw) ? raw : "A";
}

export function PrototypeTable() {
  const [variant, setVariant] = useState<VariantKey>(readVariant);

  const selectVariant = useCallback((key: string): void => {
    if (!isVariantKey(key)) {
      return;
    }
    setVariant(key);
    const url = new URL(window.location.href);
    url.searchParams.set("variant", key);
    window.history.replaceState(null, "", url.toString());
  }, []);

  useEffect(() => {
    const onPopState = (): void => setVariant(readVariant());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      const index = VARIANTS.findIndex((item) => item.key === variant);
      const step = event.key === "ArrowRight" ? 1 : -1;
      const next = VARIANTS[(index + step + VARIANTS.length) % VARIANTS.length];
      if (next !== undefined) {
        selectVariant(next.key);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [variant, selectVariant]);

  return (
    <>
      {variant === "A" && <VariantA game={prototypeGame} />}
      {variant === "B" && <VariantB game={prototypeGame} />}
      {variant === "C" && <VariantC game={prototypeGame} />}
      {variant === "D" && <VariantD game={prototypeGameSix} />}
      {variant === "E" && <VariantE game={prototypeGameSix} />}
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={selectVariant} />
    </>
  );
}
