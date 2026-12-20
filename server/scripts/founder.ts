/**
 * Procedura amministrativa per nominare il Founder.
 * Serve accesso diretto al database (file locale, oppure le chiavi Turso nel file .env):
 * non esiste nessuna API che permetta di diventare Founder.
 *
 *   npm run founder -- <nome_utente>          nomina Founder un account già registrato
 *   npm run founder -- --list                 mostra i Founder attuali
 *   npm run founder -- --revoke <nome_utente> riporta un Founder a Free
 */
import { createInterface } from "node:readline/promises";
import { dbFromEnv, now } from "../src/db.ts";

const args = process.argv.slice(2);
const db = await dbFromEnv();
console.log(`Database: ${process.env.TURSO_DATABASE_URL ? "Turso (cloud)" : "file locale"}`);

if (args[0] === "--list") {
  const rows = await db.all("SELECT id, username, display_name FROM users WHERE role = 'founder'");
  console.log(rows.length ? rows : "Nessun Founder.");
  process.exit(0);
}

const revoke = args[0] === "--revoke";
const username = revoke ? args[1] : args[0];
if (!username) {
  console.error("Uso: npm run founder -- <nome_utente>   (oppure --list, --revoke <nome_utente>)");
  process.exit(1);
}

const user = await db.get<{ id: number; username: string; display_name: string; role: string }>(
  "SELECT id, username, display_name, role FROM users WHERE username = ?",
  username,
);
if (!user) {
  console.error(`Utente "${username}" non trovato. Registrati prima dall'app (Impostazioni → Account Focus).`);
  process.exit(1);
}

const newRole = revoke ? "free" : "founder";
if (user.role === newRole) {
  console.log(`${user.username} è già ${newRole}.`);
  process.exit(0);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`Confermi: ${user.display_name} (@${user.username}) diventa ${newRole.toUpperCase()}? Scrivi il nome utente per confermare: `);
rl.close();
if (answer.trim().toLowerCase() !== user.username.toLowerCase()) {
  console.error("Conferma non valida. Nessuna modifica.");
  process.exit(1);
}

await db.run("UPDATE users SET role = ? WHERE id = ?", newRole, user.id);
await db.run("INSERT INTO role_audit(actor_id, target_id, old_role, new_role, note, at) VALUES (NULL, ?, ?, ?, 'cli', ?)", user.id, user.role, newRole, now());
console.log(`✅ ${user.username}: ${user.role} → ${newRole}`);
