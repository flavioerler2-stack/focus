import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { openDb } from "../src/db.ts";
import { Billing } from "../src/billing.ts";
import { createApp } from "../src/app.ts";

delete process.env.PAYMENTS_ENABLED;
let server: Server;
let base = "";
let sharedDb: Awaited<ReturnType<typeof openDb>>;

async function call(path: string, opts: { token?: string; body?: unknown } = {}) {
  const res = await fetch(base + path, {
    method: opts.body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, data: (await res.json()) as any };
}

before(async () => {
  const db = await openDb({ dataDir: ":memory:" });
  sharedDb = db;
  server = createApp({ db, billing: new Billing({ secretKey: "", webhookSecret: "", publicUrl: "http://localhost" }) });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test("sincronizzazione tra due dispositivi dello stesso account", async () => {
  const reg = await call("/auth/register", { body: { username: "sync.user", password: "password-sicura-1" } });
  const pc = reg.data.token;
  const phone = (await call("/auth/login", { body: { username: "sync.user", password: "password-sicura-1" } })).data.token;

  // Il PC carica due attività
  let r = await call("/sync/items", { token: pc, body: { changes: [
    { kind: "task", key: "1", data: { title: "Matematica" } },
    { kind: "task", key: "2", data: { title: "Storia" } },
  ] } });
  assert.equal(r.status, 200);
  assert.equal(r.data.items.length, 2);

  // Il telefono le riceve, ne modifica una e ne cancella un'altra
  r = await call("/sync/items", { token: phone, body: { changes: [
    { kind: "task", key: "1", data: { title: "Matematica (fatto)" } },
    { kind: "task", key: "2", data: null },
  ] } });
  assert.deepEqual(r.data.items.map((i: any) => i.data.title), ["Matematica (fatto)"]);

  // Il PC vede le modifiche del telefono
  r = await call("/sync/items", { token: pc, body: { changes: [] } });
  assert.equal(r.data.items.length, 1);
  assert.equal(r.data.items[0].data.title, "Matematica (fatto)");

  // Un altro utente non vede niente
  const other = (await call("/auth/register", { body: { username: "altro", password: "password-sicura-1" } })).data.token;
  assert.equal((await call("/sync/items", { token: other, body: { changes: [] } })).data.items.length, 0);

  // Senza accesso: rifiutato. Tipo non valido: rifiutato.
  assert.equal((await call("/sync/items", { body: { changes: [] } })).status, 401);
  assert.equal((await call("/sync/items", { token: pc, body: { changes: [{ kind: "users", key: "x", data: {} }] } })).status, 400);
});

test("la sessione online si rinnova quando si usa l'app", async () => {
  const reg = await call("/auth/register", { body: { username: "rinnovo.test", displayName: "R", password: "password-lunga-1" } });
  const token = reg.data.token as string;
  // La sessione sta per scadere tra un'ora...
  await sharedDb.run("UPDATE sessions SET expires_at = ? WHERE user_id = ?", Date.now() + 3_600_000, reg.data.user.id);
  assert.equal((await call("/me", { token })).status, 200);
  // ...e dopo una richiesta dura di nuovo 30 giorni.
  const s = await sharedDb.get<{ expires_at: number }>("SELECT expires_at FROM sessions WHERE user_id = ?", reg.data.user.id);
  assert.ok(s!.expires_at > Date.now() + 29 * 86_400_000);
});
