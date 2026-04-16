import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/app.css";
import { bootstrapAppearanceToRoot } from "./theme/appearanceRoot";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Missing #root mount element");
}

void bootstrapAppearanceToRoot(rootElement, window.codex)
  .catch(() => undefined)
  .finally(() => {
    createRoot(rootElement).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
