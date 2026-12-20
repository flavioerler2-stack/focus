import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import Stripe from "stripe";
import { openDb, type DB } from "../src/db.ts";
import { Billing } from "../src/billing.ts";
import { createApp } from "../src/app.ts";

const WH_SECRET = "whsec_test_focus_secret";
let server: Server;
let base = "";
let db: DB;
const stripe = new Stripe("sk_test_placeholder");

async function call(path: string, opts: { method?: string; token?: string; body?: unknown; headers?: Record<string, string>; raw?: string } = {}) {
  const res = await fetch(base + path, {
    method: opts.method ?? (opts.body || opts.raw ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...opts.headers,
    },
    body: opts.raw ?? (opts.body ? JSON.stringify(opts.body) : undefined),
  });
  return { status: res.status, data: (await res.json()) as any };
}

async function register(username: string) {
  const r = await call("/auth/register", { body: { username, displayName: username, password: "password-sicura-1" } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return { token: r.data.token as string, id: r.data.user.id as number };
}

function webhook(event: object, secret = WH_SECRET) {
  const payload = JSON.stringify(event);
  const sig = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return call("/webhooks/stripe", { raw: payload, headers: { "Stripe-Signature": sig } });
}

const subEvent = (id: string, type: string, userId: number, status: string, extra: object = {}) => ({
  id,
  type,
  object: "event",
  data: {
    object: {
      id: "sub_test_1",
      object: "subscription",
      customer: "cus_test_1",
      status,
      cancel_at_period_end: false,
      created: Math.floor(Date.now() / 1000),
      metadata: { focus_user_id: String(userId) },
      items: { data: [{ price: { id: "price_test", unit_amount: 499 }, current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }] },
      ...extra,
    },
  },
});

let founder: { token: string; id: number };
let alice: { token: string; id: number };
let bob: { token: string; id: number };

before(async () => {
  process.env.PAYMENTS_ENABLED = "true";
  db = await openDb({ dataDir: ":memory:" });
  const billing = new Billing({ secretKey: "", webhookSecret: WH_SECRET, publicUrl: "http://localhost" });
  server = createApp({ db, billing });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  founder = await register("fondatore");
  alice = await register("alice");
  bob = await register("bob");
  // Procedura amministrativa: il Founder si nomina SOLO con accesso diretto al DB (script CLI)
  await db.run("UPDATE users SET role='founder' WHERE id = ?", founder.id);
});

after(() => server.close());

test("i nuovi account sono FREE e non possono auto-promuoversi", async () => {
  const me = await call("/me", { token: alice.token });
  assert.equal(me.data.user.role, "free");
  assert.equal(me.data.user.entitlements.premium, false);
  // Tentativo di registrarsi con un ruolo
  const r = await call("/auth/register", { body: { username: "furbo", password: "password-sicura-1", role: "founder" } });
  assert.equal(r.data.user.role, "free");
  // Tentativo di cambiare il proprio ruolo dal profilo
  const p = await call("/me", { method: "PATCH", token: alice.token, body: { displayName: "Alice", role: "founder" } });
  assert.equal(p.data.user.role, "free");
  // Tentativo di usare le API del Founder
  const a = await call(`/admin/users/${alice.id}/role`, { token: alice.token, body: { role: "friends" } });
  assert.equal(a.status, 403);
  const s = await call("/admin/stats", { token: alice.token });
  assert.equal(s.status, 403);
});

test("le funzioni Premium sono bloccate lato server per FREE", async () => {
  const r = await call("/premium/insights", { token: alice.token, body: { tasks: [], sessions: [] } });
  assert.equal(r.status, 402);
  const s = await call("/sync", { token: alice.token });
  assert.equal(s.status, 402);
});

test("FOUNDER: accesso completo e pannello admin", async () => {
  const me = await call("/me", { token: founder.token });
  assert.equal(me.data.user.role, "founder");
  assert.equal(me.data.user.entitlements.admin, true);
  const r = await call("/premium/plan", { token: founder.token, body: { tasks: [{ id: 1, title: "Verifica storia", priority: 1, dueDate: null, estimateMin: 90, status: "todo" }], minutesPerDay: [60, 60, 60, 60, 60, 60, 60] } });
  assert.equal(r.status, 200);
  assert.equal(r.data.totalPlanned, 90);
  const users = await call("/admin/users?q=ali", { token: founder.token });
  assert.equal(users.data.users.length, 1);
});

test("FRIENDS: solo il Founder lo assegna e lo revoca", async () => {
  const g = await call(`/admin/users/${bob.id}/role`, { token: founder.token, body: { role: "friends" } });
  assert.equal(g.status, 200);
  assert.equal(g.data.user.role, "friends");
  let me = await call("/me", { token: bob.token });
  assert.equal(me.data.user.role, "friends");
  assert.equal((await call("/premium/insights", { token: bob.token, body: { tasks: [], sessions: [] } })).status, 200);
  // Un Friends non può assegnare ruoli
  assert.equal((await call(`/admin/users/${alice.id}/role`, { token: bob.token, body: { role: "friends" } })).status, 403);
  // Il Founder non può assegnare Founder o Premium, né toccare un Founder
  assert.equal((await call(`/admin/users/${alice.id}/role`, { token: founder.token, body: { role: "founder" } })).status, 400);
  assert.equal((await call(`/admin/users/${alice.id}/role`, { token: founder.token, body: { role: "premium" } })).status, 400);
  assert.equal((await call(`/admin/users/${founder.id}/role`, { token: founder.token, body: { role: "free" } })).status, 400);
  // Revoca
  await call(`/admin/users/${bob.id}/role`, { token: founder.token, body: { role: "free" } });
  me = await call("/me", { token: bob.token });
  assert.equal(me.data.user.role, "free");
  const audit = (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM role_audit WHERE target_id = ?", bob.id))!;
  assert.equal(audit.n, 2);
});

test("webhook con firma non valida viene rifiutato", async () => {
  const r = await webhook(subEvent("evt_bad", "customer.subscription.created", alice.id, "active"), "whsec_sbagliato");
  assert.equal(r.status, 400);
  const nosig = await call("/webhooks/stripe", { raw: JSON.stringify(subEvent("evt_bad2", "customer.subscription.created", alice.id, "active")) });
  assert.equal(nosig.status, 400);
  assert.equal((await call("/me", { token: alice.token })).data.user.role, "free");
});

test("PREMIUM: attivazione, rinnovo, pagamento fallito, disdetta", async () => {
  // Attivazione
  let r = await webhook(subEvent("evt_1", "customer.subscription.created", alice.id, "active"));
  assert.equal(r.status, 200);
  let me = await call("/me", { token: alice.token });
  assert.equal(me.data.user.role, "premium");
  assert.equal(me.data.user.subscription.status, "active");
  assert.equal((await call("/premium/insights", { token: alice.token, body: { tasks: [], sessions: [] } })).status, 200);

  // Idempotenza: lo stesso evento non viene riapplicato
  r = await webhook(subEvent("evt_1", "customer.subscription.created", alice.id, "active"));
  assert.equal(r.data.duplicate, true);

  // Primo pagamento riuscito
  const invoice = (id: string, type: string, extra: object = {}) => ({
    id,
    type,
    object: "event",
    data: { object: { id: `in_${id}`, object: "invoice", customer: "cus_test_1", subscription: "sub_test_1", amount_paid: 499, amount_due: 499, currency: "eur", created: Math.floor(Date.now() / 1000), lines: { data: [{ period: { end: Math.floor(Date.now() / 1000) + 31 * 86400 } }] }, ...extra } },
  });
  await webhook(invoice("evt_2", "invoice.paid"));

  // Pagamento fallito → past_due (tolleranza: Premium resta attivo)
  await webhook(invoice("evt_3", "invoice.payment_failed", { amount_paid: 0 }));
  me = await call("/me", { token: alice.token });
  assert.equal(me.data.user.subscription.status, "past_due");
  assert.equal(me.data.user.role, "premium");

  // Rinnovo riuscito → torna active
  await webhook(invoice("evt_4", "invoice.paid"));
  me = await call("/me", { token: alice.token });
  assert.equal(me.data.user.subscription.status, "active");

  // Disdetta a fine periodo
  await webhook(subEvent("evt_5", "customer.subscription.updated", alice.id, "active", { cancel_at_period_end: true }));
  me = await call("/me", { token: alice.token });
  assert.equal(me.data.user.subscription.cancelAtPeriodEnd, true);
  assert.equal(me.data.user.role, "premium");

  // Fine abbonamento → FREE
  await webhook(subEvent("evt_6", "customer.subscription.deleted", alice.id, "canceled"));
  me = await call("/me", { token: alice.token });
  assert.equal(me.data.user.role, "free");
  assert.equal((await call("/premium/insights", { token: alice.token, body: { tasks: [], sessions: [] } })).status, 402);
});

test("statistiche Founder: abbonamenti e ricavi", async () => {
  const s = await call("/admin/stats", { token: founder.token });
  assert.equal(s.status, 200);
  assert.equal(s.data.revenue.totalCents, 998);
  assert.equal(s.data.revenue.failed30, 1);
  assert.equal(s.data.revenue.mrrCents, 0); // l'unico abbonamento è stato cancellato
  assert.equal(s.data.users.byRole.founder, 1);
  const subs = await call("/admin/subscriptions", { token: founder.token });
  assert.equal(subs.data.subscriptions[0].status, "canceled");
});

test("sincronizzazione cloud (Premium)", async () => {
  const put = await call("/sync", { method: "PUT", token: founder.token, body: { data: { tasks: [{ title: "x" }] } } });
  assert.equal(put.status, 200);
  const get = await call("/sync", { token: founder.token });
  assert.deepEqual(get.data.data, { tasks: [{ title: "x" }] });
});

test("login: password errata rifiutata, sessione non valida rifiutata", async () => {
  assert.equal((await call("/auth/login", { body: { username: "alice", password: "sbagliata" } })).status, 401);
  assert.equal((await call("/auth/login", { body: { username: "alice", password: "password-sicura-1" } })).status, 200);
  assert.equal((await call("/me", { token: "token-falso" })).status, 401);
});
