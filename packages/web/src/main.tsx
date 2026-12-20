import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("missing #root element");
}

const root: HTMLElement = rootElement;

/**
 * Dev-only throwaway prototype route (`/prototype/table`). Dynamic import and
 * `import.meta.env.DEV` keep it out of production builds; the switcher and the
 * variants are not reachable once built.
 */
async function render(): Promise<void> {
  if (import.meta.env.DEV && window.location.pathname === "/prototype/table") {
    const { PrototypeTable } = await import("./prototype/table/PrototypeTable");
    createRoot(root).render(
      <StrictMode>
        <PrototypeTable />
      </StrictMode>,
    );
    return;
  }

  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void render();
