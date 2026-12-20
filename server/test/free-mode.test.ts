import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { openDb, type DB } from "../src/db.ts";
import { Billing } from "../src/billing.ts";
import { createApp } from "../src/app.ts";

// Modalità predefinita: Focus gratis (PAYMENTS_ENABLED non impostato)
delete process.env.PAYMENTS_ENABLED;

let server: Server;
let base = "";
let db: DB;

async function call(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await fetch(base + path, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json", ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, data: (await res.json()) as any };
}

before(async () => {
  db = await openDb({ dataDir: ":memory:" });
  server = createApp({ db, billing: new Billing({ secretKey: "", webhookSecret: "", publicUrl: "http://localhost" }) });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test("modalità gratis: un utente Free ha tutte le funzioni sbloccate", async () => {
  const r = await call("/auth/register", { body: { username: "gratis", password: "password-sicura-1" } });
  const t = r.data.token;
  assert.equal(r.data.user.role, "free");
  assert.equal(r.data.user.entitlements.premium, true);
  assert.equal(r.data.user.paymentsEnabled, false);
  assert.equal((await call("/premium/insights", { token: t, body: { tasks: [], sessions: [] } })).status, 200);
  assert.equal((await call("/sync", { token: t })).status, 200);
  // Pagamenti spenti
  assert.equal((await call("/billing/checkout", { token: t, body: {} })).status, 503);
  // I privilegi del Founder restano protetti
  assert.equal((await call("/admin/stats", { token: t })).status, 403);
});

test("modalità gratis: i badge Founder e Friends restano", async () => {
  const f = await call("/auth/register", { body: { username: "capo", password: "password-sicura-1" } });
  const a = await call("/auth/register", { body: { username: "amico", password: "password-sicura-1" } });
  await db.run("UPDATE users SET role='founder' WHERE id = ?", f.data.user.id);
  const g = await call(`/admin/users/${a.data.user.id}/role`, { token: f.data.token, body: { role: "friends" } });
  assert.equal(g.data.user.role, "friends");
  assert.equal((await call("/me", { token: f.data.token })).data.user.role, "founder");
});
