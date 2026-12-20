import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import type { DB } from "./db.ts";
import { now } from "./db.ts";
import { applyStripeEvent, type Billing } from "./billing.ts";
import {
  activeSubscription,
  effectiveRole,
  entitlements,
  hasPremium,
  latestSubscription,
  paymentsEnabled,
  PREMIUM_STATUSES,
  type EffectiveRole,
  type StoredRole,
} from "./roles.ts";
import { smartPlan, studyPlan, weeklyInsights } from "./premium.ts";

const SESSION_DAYS = 30;
const SYNC_KINDS = new Set(["task", "dump", "session", "prefs"]);
const MAX_BODY = 5 * 1024 * 1024;

interface UserRow {
  id: number;
  username: string;
  display_name: string;
  password_hash: string;
  role: StoredRole;
  stripe_customer_id: string | null;
  created_at: number;
  last_seen: number | null;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, "Richiesta troppo grande."));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function page(res: ServerResponse, title: string, text: string) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#0d0d12;color:#f2f2f5;font:16px system-ui,Segoe UI,sans-serif">
<div style="text-align:center;max-width:420px;padding:24px"><div style="width:56px;height:56px;margin:0 auto 20px;border-radius:16px;background:linear-gradient(135deg,#7c6cff,#4338ca)"></div>
<h1 style="font-size:26px;margin:0 0 8px">${title}</h1><p style="color:#a1a1ae;line-height:1.5">${text}</p></div></body></html>`);
}

// Limite tentativi di accesso (per nome utente + IP)
const attempts = new Map<string, { n: number; until: number }>();
function checkRate(key: string) {
  const a = attempts.get(key);
  if (a && a.until > now() && a.n >= 8) throw new HttpError(429, "Troppi tentativi. Riprova tra qualche minuto.");
}
function failRate(key: string) {
  const a = attempts.get(key);
  if (!a || a.until < now()) attempts.set(key, { n: 1, until: now() + 15 * 60_000 });
  else a.n++;
}

export interface AppDeps {
  db: DB;
  billing: Billing;
  allowedOrigins?: string[];
  allowedOriginPattern?: RegExp;
}

export function createApp({ db, billing, allowedOrigins, allowedOriginPattern }: AppDeps): Server {
  const origins = new Set(allowedOrigins ?? ["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost", "http://localhost:1420"]);

  async function publicUser(u: UserRow) {
    const role = await effectiveRole(db, u);
    const sub = await latestSubscription(db, u.id);
    return {
      id: u.id,
      username: u.username,
      displayName: u.display_name,
      role,
      createdAt: u.created_at,
      entitlements: entitlements(role),
      paymentsEnabled: paymentsEnabled(),
      subscription: sub
        ? {
            status: sub.status,
            active: PREMIUM_STATUSES.includes(sub.status),
            currentPeriodEnd: sub.current_period_end,
            cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
            amountCents: sub.amount_cents,
          }
        : null,
    };
  }

  async function newSession(userId: number) {
    const token = randomBytes(32).toString("base64url");
    await db.run(
      "INSERT INTO sessions(token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      sha256(token),
      userId,
      now(),
      now() + SESSION_DAYS * 86_400_000,
    );
    return token;
  }

  async function auth(req: IncomingMessage): Promise<UserRow> {
    const h = req.headers.authorization ?? "";
    const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    if (!token) throw new HttpError(401, "Accesso richiesto.");
    const row = await db.get<UserRow>(
      "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
      sha256(token),
      now(),
    );
    if (!row) throw new HttpError(401, "Sessione scaduta: accedi di nuovo.");
    await db.run("UPDATE users SET last_seen = ? WHERE id = ?", now(), row.id);
    // Scadenza "a rinnovo": chi usa l'app resta collegato (al massimo una scrittura al giorno).
    await db.run(
      "UPDATE sessions SET expires_at = ? WHERE token_hash = ? AND expires_at < ?",
      now() + SESSION_DAYS * 86_400_000,
      sha256(token),
      now() + (SESSION_DAYS - 1) * 86_400_000,
    );
    return row;
  }

  async function requirePremium(u: UserRow) {
    if (!hasPremium(await effectiveRole(db, u))) throw new HttpError(402, "Questa funzione è disponibile con Focus Premium.");
  }

  function requireFounder(u: UserRow) {
    if (u.role !== "founder") throw new HttpError(403, "Riservato al Founder.");
  }

  function requirePayments() {
    if (!paymentsEnabled()) throw new HttpError(503, "Focus è gratis: i pagamenti sono disattivati.");
    if (!billing.configured) throw new HttpError(503, "Pagamenti non ancora configurati sul server (manca STRIPE_SECRET_KEY).");
  }

  async function body<T>(req: IncomingMessage): Promise<T> {
    const raw = await readBody(req);
    if (!raw.length) return {} as T;
    try {
      return JSON.parse(raw.toString("utf8")) as T;
    } catch {
      throw new HttpError(400, "JSON non valido.");
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = req.method ?? "GET";
    const ip = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "").split(",")[0].trim();

    // ----- Pubblici -----
    if (method === "GET" && (path === "/health" || path === "/"))
      return json(res, 200, { ok: true, payments: paymentsEnabled(), billing: billing.configured, testMode: billing.testMode });

    if (method === "GET" && path === "/billing/success")
      return page(res, "Benvenuto in Premium! 🎉", "Pagamento ricevuto. Torna su Focus: le funzioni Premium si attivano in pochi secondi.");
    if (method === "GET" && path === "/billing/cancelled") return page(res, "Pagamento annullato", "Nessun addebito. Puoi tornare su Focus quando vuoi.");
    if (method === "GET" && path === "/billing/portal-done") return page(res, "Fatto", "Le modifiche al tuo abbonamento sono state salvate. Torna su Focus.");

    if (method === "POST" && path === "/webhooks/stripe") {
      const raw = await readBody(req);
      let event;
      try {
        event = billing.verify(raw, req.headers["stripe-signature"] as string | undefined);
      } catch (e) {
        return json(res, 400, { error: `Webhook rifiutato: ${(e as Error).message}` });
      }
      const r = await applyStripeEvent(db, event);
      return json(res, 200, { received: true, ...r });
    }

    if (method === "POST" && path === "/auth/register") {
      const b = await body<{ username?: string; displayName?: string; password?: string }>(req);
      const username = String(b.username ?? "").trim();
      const password = String(b.password ?? "");
      if (!/^[\p{L}\d._-]{3,32}$/u.test(username)) throw new HttpError(400, "Nome utente: 3-32 caratteri tra lettere, numeri, punto, trattino e _.");
      if (password.length < 8) throw new HttpError(400, "La password dell'account online deve avere almeno 8 caratteri.");
      if (await db.get("SELECT id FROM users WHERE username = ?", username)) throw new HttpError(409, "Nome utente già in uso.");
      const displayName = String(b.displayName ?? "").trim().slice(0, 60) || username;
      const hash = await argonHash(password);
      // Ogni nuovo account nasce FREE: nessun campo del client può impostare il ruolo.
      const r = await db.run(
        "INSERT INTO users(username, display_name, password_hash, role, created_at, last_seen) VALUES (?, ?, ?, 'free', ?, ?)",
        username,
        displayName,
        hash,
        now(),
        now(),
      );
      const user = (await db.get<UserRow>("SELECT * FROM users WHERE id = ?", r.lastInsertRowid))!;
      return json(res, 201, { token: await newSession(user.id), user: await publicUser(user) });
    }

    if (method === "POST" && path === "/auth/login") {
      const b = await body<{ username?: string; password?: string }>(req);
      const username = String(b.username ?? "").trim();
      const key = `${username.toLowerCase()}|${ip}`;
      checkRate(key);
      const user = await db.get<UserRow>("SELECT * FROM users WHERE username = ?", username);
      if (!user || !(await argonVerify(user.password_hash, String(b.password ?? "")))) {
        failRate(key);
        throw new HttpError(401, "Nome utente o password non corretti.");
      }
      attempts.delete(key);
      return json(res, 200, { token: await newSession(user.id), user: await publicUser(user) });
    }

    // ----- Autenticati -----
    const user = await auth(req);

    if (method === "POST" && path === "/auth/logout") {
      const token = (req.headers.authorization ?? "").slice(7).trim();
      await db.run("DELETE FROM sessions WHERE token_hash = ?", sha256(token));
      return json(res, 200, { ok: true });
    }

    if (method === "GET" && path === "/me") return json(res, 200, { user: await publicUser(user) });

    if (method === "PATCH" && path === "/me") {
      const b = await body<{ displayName?: string; role?: unknown }>(req);
      // Qualsiasi tentativo di cambiare il proprio ruolo viene ignorato: solo displayName è modificabile.
      const name = String(b.displayName ?? "").trim().slice(0, 60);
      if (!name) throw new HttpError(400, "Il nome non può essere vuoto.");
      await db.run("UPDATE users SET display_name = ? WHERE id = ?", name, user.id);
      return json(res, 200, { user: await publicUser({ ...user, display_name: name }) });
    }

    // ----- Abbonamento (attivo solo con PAYMENTS_ENABLED=true) -----
    if (method === "POST" && path === "/billing/checkout") {
      requirePayments();
      const role = await effectiveRole(db, user);
      if (role === "founder" || role === "friends") throw new HttpError(400, "Hai già Premium gratis con il tuo ruolo.");
      if (await activeSubscription(db, user.id)) throw new HttpError(400, "Hai già un abbonamento attivo.");
      return json(res, 200, { url: await billing.createCheckout(db, user) });
    }

    if (method === "POST" && path === "/billing/portal") {
      requirePayments();
      if (!user.stripe_customer_id) throw new HttpError(400, "Nessun abbonamento da gestire.");
      return json(res, 200, { url: await billing.createPortal(user.stripe_customer_id) });
    }

    if (method === "POST" && (path === "/billing/cancel" || path === "/billing/resume")) {
      requirePayments();
      const sub = await activeSubscription(db, user.id);
      if (!sub) throw new HttpError(400, "Nessun abbonamento attivo.");
      const updated = await billing.setCancelAtPeriodEnd(sub.id, path === "/billing/cancel");
      await db.run("UPDATE subscriptions SET cancel_at_period_end = ?, updated_at = ? WHERE id = ?", updated.cancel_at_period_end ? 1 : 0, now(), sub.id);
      return json(res, 200, { user: await publicUser(user) });
    }

    // ----- Funzioni avanzate (controllo lato server) -----
    if (path.startsWith("/premium/") || path.startsWith("/sync")) await requirePremium(user);

    // Sincronizzazione automatica tra dispositivi: ogni elemento ha la sua chiave e vince l'ultima modifica.
    if (method === "POST" && path === "/sync/items") {
      const b = await body<{ changes?: { kind?: string; key?: string; data?: unknown }[] }>(req);
      const changes = Array.isArray(b.changes) ? b.changes : [];
      if (changes.length > 5000) throw new HttpError(400, "Troppe modifiche in una volta.");
      const t = now();
      const stmts = changes.map((c) => {
        if (!c || !SYNC_KINDS.has(String(c.kind)) || typeof c.key !== "string" || !c.key || c.key.length > 80)
          throw new HttpError(400, "Modifica non valida.");
        const data = c.data === null || c.data === undefined ? null : JSON.stringify(c.data);
        if (data && data.length > 200_000) throw new HttpError(413, "Elemento troppo grande.");
        return {
          sql: `INSERT INTO sync_items(user_id, kind, key, data, deleted, updated_at) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, kind, key) DO UPDATE SET data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at`,
          args: [user.id, String(c.kind), c.key, data, data === null ? 1 : 0, t],
        };
      });
      if (stmts.length) await db.c.batch(stmts, "write");
      const rows = await db.all<{ kind: string; key: string; data: string }>(
        "SELECT kind, key, data FROM sync_items WHERE user_id = ? AND deleted = 0",
        user.id,
      );
      return json(res, 200, { items: rows.map((r) => ({ kind: r.kind, key: r.key, data: JSON.parse(r.data) })), serverTime: t });
    }

    if (method === "POST" && path === "/premium/plan") return json(res, 200, smartPlan(await body(req)));
    if (method === "POST" && path === "/premium/insights") return json(res, 200, weeklyInsights(await body(req)));
    if (method === "POST" && path === "/premium/study-plan") {
      try {
        return json(res, 200, studyPlan(await body(req)));
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(400, (e as Error).message);
      }
    }

    if (method === "GET" && path === "/sync") {
      const row = await db.get<{ data: string; updated_at: number }>("SELECT data, updated_at FROM sync_data WHERE user_id = ?", user.id);
      return json(res, 200, row ? { data: JSON.parse(row.data), updatedAt: row.updated_at } : { data: null, updatedAt: null });
    }
    if (method === "PUT" && path === "/sync") {
      const b = await body<{ data?: unknown }>(req);
      if (!b.data || typeof b.data !== "object") throw new HttpError(400, "Dati mancanti.");
      const t = now();
      await db.run(
        "INSERT INTO sync_data(user_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
        user.id,
        JSON.stringify(b.data),
        t,
      );
      return json(res, 200, { updatedAt: t });
    }

    // ----- Pannello Founder -----
    if (path.startsWith("/admin/")) requireFounder(user);

    if (method === "GET" && path === "/admin/users") {
      const q = (url.searchParams.get("q") ?? "").trim();
      const rows = await db.all<UserRow>(
        "SELECT * FROM users WHERE username LIKE ? OR display_name LIKE ? ORDER BY created_at DESC LIMIT 200",
        `%${q}%`,
        `%${q}%`,
      );
      const users = [];
      for (const u of rows) users.push({ ...(await publicUser(u)), lastSeen: u.last_seen, storedRole: u.role });
      return json(res, 200, { users });
    }

    const roleMatch = path.match(/^\/admin\/users\/(\d+)\/role$/);
    if (method === "POST" && roleMatch) {
      const targetId = Number(roleMatch[1]);
      const b = await body<{ role?: string }>(req);
      // Il Founder può solo concedere o revocare "friends". Founder e Premium non si assegnano da qui.
      if (b.role !== "friends" && b.role !== "free") throw new HttpError(400, "Puoi assegnare solo Friends o tornare a Free.");
      if (targetId === user.id) throw new HttpError(400, "Non puoi cambiare il tuo ruolo.");
      const target = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", targetId);
      if (!target) throw new HttpError(404, "Utente non trovato.");
      if (target.role === "founder") throw new HttpError(403, "Il ruolo Founder non si modifica da qui.");
      if (target.role !== b.role) {
        await db.run("UPDATE users SET role = ? WHERE id = ?", b.role, targetId);
        await db.run(
          "INSERT INTO role_audit(actor_id, target_id, old_role, new_role, at) VALUES (?, ?, ?, ?, ?)",
          user.id,
          targetId,
          target.role,
          b.role,
          now(),
        );
      }
      return json(res, 200, { user: await publicUser({ ...target, role: b.role as StoredRole }) });
    }

    if (method === "GET" && path === "/admin/subscriptions") {
      const rows = await db.all(
        "SELECT s.*, u.username, u.display_name FROM subscriptions s JOIN users u ON u.id = s.user_id ORDER BY s.updated_at DESC LIMIT 300",
      );
      return json(res, 200, {
        subscriptions: rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          username: r.username,
          displayName: r.display_name,
          status: r.status,
          amountCents: r.amount_cents,
          currentPeriodEnd: r.current_period_end,
          cancelAtPeriodEnd: Boolean(r.cancel_at_period_end),
          updatedAt: r.updated_at,
        })),
      });
    }

    if (method === "GET" && path === "/admin/stats") {
      const users = await db.all<UserRow>("SELECT * FROM users");
      const byRole: Record<EffectiveRole, number> = { free: 0, premium: 0, friends: 0, founder: 0 };
      for (const u of users) byRole[await effectiveRole(db, u)]++;
      const ph = PREMIUM_STATUSES.map(() => "?").join(",");
      const active = (await db.get<{ n: number; mrr: number }>(
        `SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS mrr FROM subscriptions WHERE status IN (${ph})`,
        ...PREMIUM_STATUSES,
      ))!;
      const pastDue = (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'past_due'"))!.n;
      const cancelling = (await db.get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM subscriptions WHERE cancel_at_period_end = 1 AND status IN (${ph})`,
        ...PREMIUM_STATUSES,
      ))!.n;
      const since30 = now() - 30 * 86_400_000;
      const revenue = (await db.get<{ total: number; last30: number }>(
        "SELECT COALESCE(SUM(amount_cents),0) AS total, COALESCE(SUM(CASE WHEN created_at >= ? THEN amount_cents END),0) AS last30 FROM payments WHERE status = 'paid'",
        since30,
      ))!;
      const failed30 = (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM payments WHERE status = 'failed' AND created_at >= ?", since30))!.n;
      const signups30 = users.filter((u) => u.created_at >= since30).length;
      const active7 = users.filter((u) => (u.last_seen ?? 0) >= now() - 7 * 86_400_000).length;
      const months = [];
      for (let i = 0; i < 6; i++) {
        const d = new Date();
        d.setDate(1);
        d.setHours(0, 0, 0, 0);
        d.setMonth(d.getMonth() - (5 - i));
        const end = new Date(d);
        end.setMonth(end.getMonth() + 1);
        const r = (await db.get<{ c: number }>(
          "SELECT COALESCE(SUM(amount_cents),0) AS c FROM payments WHERE status='paid' AND created_at >= ? AND created_at < ?",
          d.getTime(),
          end.getTime(),
        ))!;
        months.push({ month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, cents: r.c });
      }
      return json(res, 200, {
        users: { total: users.length, byRole, signups30, active7 },
        subscriptions: { active: active.n, pastDue, cancelling },
        revenue: { mrrCents: active.mrr, totalCents: revenue.total, last30Cents: revenue.last30, failed30, months },
        billing: { configured: billing.configured, testMode: billing.testMode, enabled: paymentsEnabled() },
      });
    }

    throw new HttpError(404, "Risorsa non trovata.");
  }

  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && (origins.has(origin) || allowedOriginPattern?.test(origin))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }
    try {
      await handle(req, res);
    } catch (e) {
      if (e instanceof HttpError) return json(res, e.status, { error: e.message });
      console.error(e);
      json(res, 500, { error: "Errore del server." });
    }
  });
}
