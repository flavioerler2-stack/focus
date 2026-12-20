import { dbFromEnv } from "./db.ts";
import { Billing } from "./billing.ts";
import { createApp } from "./app.ts";
import { paymentsEnabled } from "./roles.ts";

const port = Number(process.env.PORT ?? 8787);
const db = await dbFromEnv();
const billing = new Billing({
  secretKey: process.env.STRIPE_SECRET_KEY ?? "",
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
  publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ""),
});

const extraOrigins = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
createApp({
  db,
  billing,
  allowedOrigins: ["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost", "http://localhost:1420", ...extraOrigins],
  // La web app su Render (focus-web.onrender.com o focus-web-xxxx.onrender.com)
  allowedOriginPattern: /^https:\/\/focus-web(-[a-z0-9]+)?\.onrender\.com$/,
}).listen(port, "0.0.0.0", () => {
  console.log(`Focus server su porta ${port}`);
  console.log(`Database: ${process.env.TURSO_DATABASE_URL ? "Turso (cloud)" : "file locale"}`);
  console.log(paymentsEnabled() ? `Pagamenti ATTIVI (Stripe ${billing.testMode ? "test" : "LIVE"})` : "Focus gratis: pagamenti disattivati, tutto sbloccato");
});
