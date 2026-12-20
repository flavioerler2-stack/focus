import { createClient, type Client, type InValue } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  -- Ruolo assegnato (il Premium NON si salva qui: deriva solo da un abbonamento Stripe attivo)
  role TEXT NOT NULL DEFAULT 'free' CHECK (role IN ('free','friends','founder')),
  stripe_customer_id TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER
);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions(
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  price_id TEXT,
  amount_cents INTEGER NOT NULL DEFAULT 499,
  current_period_end INTEGER,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payments(
  id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  subscription_id TEXT,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS stripe_events(
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS role_audit(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  target_id INTEGER NOT NULL,
  old_role TEXT NOT NULL,
  new_role TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_data(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_items(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  data TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, key)
);
CREATE INDEX IF NOT EXISTS idx_subs_user ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
`;

type Row = Record<string, unknown>;

/**
 * Accesso al database. Funziona sia con un file SQLite locale (sviluppo)
 * sia con Turso (libSQL nel cloud, piano gratuito) quando il server è online.
 */
export class DB {
  c: Client;
  constructor(c: Client) {
    this.c = c;
  }
  async get<T = Row>(sql: string, ...args: InValue[]): Promise<T | undefined> {
    const r = await this.c.execute({ sql, args });
    return (r.rows[0] as unknown as T) ?? undefined;
  }
  async all<T = Row>(sql: string, ...args: InValue[]): Promise<T[]> {
    const r = await this.c.execute({ sql, args });
    return r.rows as unknown as T[];
  }
  async run(sql: string, ...args: InValue[]) {
    const r = await this.c.execute({ sql, args });
    return { changes: r.rowsAffected, lastInsertRowid: Number(r.lastInsertRowid ?? 0) };
  }
}

export interface DbOptions {
  url?: string; // es. libsql://focus-xxx.turso.io
  authToken?: string;
  dataDir?: string; // usato se url manca
}

export async function openDb(opts: DbOptions): Promise<DB> {
  let url = opts.url;
  if (!url) {
    const dir = opts.dataDir ?? "./data";
    if (dir === ":memory:") url = ":memory:";
    else {
      mkdirSync(dir, { recursive: true });
      url = `file:${join(dir, "focus-server.db").replace(/\\/g, "/")}`;
    }
  }
  const client = createClient({ url, authToken: opts.authToken, intMode: "number" });
  if (!url.startsWith("libsql:") && !url.startsWith("https:")) {
    await client.execute("PRAGMA foreign_keys = ON");
  }
  await client.executeMultiple(SCHEMA);
  return new DB(client);
}

export function dbFromEnv() {
  return openDb({
    url: process.env.TURSO_DATABASE_URL || undefined,
    authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    dataDir: process.env.DATA_DIR ?? "./data",
  });
}

export const now = () => Date.now();
