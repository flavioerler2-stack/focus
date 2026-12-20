import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "./index.css";

async function start() {
  // Fuori da Tauri (iPhone, browser) i dati si salvano nel browser.
  if (!("__TAURI_INTERNALS__" in window)) {
    const { installWebBackend } = await import("./lib/webBackend");
    installWebBackend();
    if ("serviceWorker" in navigator && import.meta.env.PROD) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  const { default: App } = await import("./App");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

start();
