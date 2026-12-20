import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "./index.css";

async function start() {
  // Nel browser (fuori da Tauri), durante lo sviluppo, usa dati finti.
  if (import.meta.env.DEV && !("__TAURI_INTERNALS__" in window)) await import("./dev-mock");
  const { default: App } = await import("./App");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

start();
