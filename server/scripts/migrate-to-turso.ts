/**
 * Copia utenti, registro dei ruoli e backup dal database locale (data/focus-server.db) a Turso.
 * Uso: node --env-file=.env scripts/migrate-to-turso.ts
 */
import { openDb } from "../src/db.ts";

if (!process.env.TURSO_DATABASE_URL) {
  console.error("Manca TURSO_DATABASE_URL nel file .env");
  process.exit(1);
}
const local = await openDb({ dataDir: process.env.DATA_DIR ?? "./data" });
const cloud = await openDb({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

const users = await local.all<Record<string, string | number | null>>("SELECT * FROM users ORDER BY id");
let n = 0;
for (const u of users) {
  const r = await cloud.run(
    `INSERT OR IGNORE INTO users(id, username, display_name, password_hash, role, stripe_customer_id, created_at, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    u.id, u.username, u.display_name, u.password_hash, u.role, u.stripe_customer_id, u.created_at, u.last_seen,
  );
  n += r.changes;
}
for (const a of await local.all<Record<string, string | number | null>>("SELECT * FROM role_audit ORDER BY id")) {
  await cloud.run(
    "INSERT OR IGNORE INTO role_audit(id, actor_id, target_id, old_role, new_role, note, at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    a.id, a.actor_id, a.target_id, a.old_role, a.new_role, a.note, a.at,
  );
}
for (const s of await local.all<Record<string, string | number>>("SELECT * FROM sync_data")) {
  await cloud.run("INSERT OR IGNORE INTO sync_data(user_id, data, updated_at) VALUES (?, ?, ?)", s.user_id, s.data, s.updated_at);
}
console.log(`Copiati ${n} utenti su Turso.`);
console.log(await cloud.all("SELECT id, username, role FROM users"));
