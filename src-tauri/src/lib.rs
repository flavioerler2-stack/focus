//! Backend di Focus: database SQLite locale, account con password argon2,
//! attività, brain dump, sessioni di concentrazione e preferenze.

use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use tauri::{Manager, State};

struct AppState {
    db: Mutex<Connection>,
    user: Mutex<Option<i64>>,
}

type Res<T> = Result<T, String>;

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// Millisecondi attuali, sempre crescenti: due elementi creati di seguito non hanno mai lo
/// stesso istante di creazione (serve alla sincronizzazione tra dispositivi).
fn now_ms() -> i64 {
    static LAST: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(0);
    let t = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let prev = LAST.fetch_max(t, std::sync::atomic::Ordering::SeqCst);
    if prev >= t {
        LAST.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1
    } else {
        t
    }
}

const SCHEMA: &str = r#"
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  avatar_color TEXT NOT NULL DEFAULT 'indigo',
  created_at INTEGER NOT NULL,
  last_login INTEGER
);
CREATE TABLE IF NOT EXISTS tasks(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  project TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 2,
  due_date TEXT,
  estimate_min INTEGER NOT NULL DEFAULT 30,
  energy TEXT NOT NULL DEFAULT 'media',
  steps TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'todo',
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE TABLE IF NOT EXISTS dumps(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  task_title TEXT NOT NULL DEFAULT '',
  minutes INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 1,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS app_state(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, started_at);
"#;

// ---------- Tipi ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Profile {
    id: i64,
    username: String,
    display_name: String,
    avatar_color: String,
    created_at: i64,
    last_login: Option<i64>,
}

fn profile_from_row(r: &Row) -> rusqlite::Result<Profile> {
    Ok(Profile {
        id: r.get(0)?,
        username: r.get(1)?,
        display_name: r.get(2)?,
        avatar_color: r.get(3)?,
        created_at: r.get(4)?,
        last_login: r.get(5)?,
    })
}

const PROFILE_COLS: &str = "id, username, display_name, avatar_color, created_at, last_login";

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Task {
    id: Option<i64>,
    title: String,
    #[serde(default)]
    notes: String,
    #[serde(default)]
    subject: String,
    #[serde(default)]
    project: String,
    #[serde(default = "default_priority")]
    priority: i64,
    due_date: Option<String>,
    #[serde(default = "default_estimate")]
    estimate_min: i64,
    #[serde(default = "default_energy")]
    energy: String,
    #[serde(default = "default_steps")]
    steps: serde_json::Value,
    #[serde(default = "default_status")]
    status: String,
    #[serde(default)]
    created_at: i64,
    completed_at: Option<i64>,
}

fn default_priority() -> i64 {
    2
}
fn default_estimate() -> i64 {
    30
}
fn default_energy() -> String {
    "media".into()
}
fn default_steps() -> serde_json::Value {
    serde_json::Value::Array(vec![])
}
fn default_status() -> String {
    "todo".into()
}

const TASK_COLS: &str = "id, title, notes, subject, project, priority, due_date, estimate_min, energy, steps, status, created_at, completed_at";

fn task_from_row(r: &Row) -> rusqlite::Result<Task> {
    let steps: String = r.get(9)?;
    Ok(Task {
        id: r.get(0)?,
        title: r.get(1)?,
        notes: r.get(2)?,
        subject: r.get(3)?,
        project: r.get(4)?,
        priority: r.get(5)?,
        due_date: r.get(6)?,
        estimate_min: r.get(7)?,
        energy: r.get(8)?,
        steps: serde_json::from_str(&steps).unwrap_or_else(|_| default_steps()),
        status: r.get(10)?,
        created_at: r.get(11)?,
        completed_at: r.get(12)?,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Dump {
    id: i64,
    content: String,
    processed: bool,
    created_at: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Session {
    id: Option<i64>,
    task_id: Option<i64>,
    #[serde(default)]
    task_title: String,
    minutes: i64,
    completed: bool,
    started_at: i64,
    ended_at: i64,
}

// ---------- Helper ----------

fn current_uid(state: &State<AppState>) -> Res<i64> {
    state
        .user
        .lock()
        .map_err(err)?
        .ok_or_else(|| "Sessione scaduta: accedi di nuovo.".to_string())
}

fn hash_password(pw: &str) -> Res<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(pw.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(err)
}

fn verify_password(pw: &str, hash: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => Argon2::default()
            .verify_password(pw.as_bytes(), &parsed)
            .is_ok(),
        Err(_) => false,
    }
}

fn validate_username(u: &str) -> Res<()> {
    let len = u.chars().count();
    if !(3..=32).contains(&len) {
        return Err("Il nome utente deve avere tra 3 e 32 caratteri.".into());
    }
    if !u
        .chars()
        .all(|c| c.is_alphanumeric() || c == '_' || c == '.' || c == '-')
    {
        return Err("Il nome utente può contenere solo lettere, numeri, punto, trattino e _.".into());
    }
    Ok(())
}

fn validate_password(p: &str) -> Res<()> {
    if p.chars().count() < 6 {
        return Err("La password deve avere almeno 6 caratteri.".into());
    }
    Ok(())
}

fn get_profile(db: &Connection, id: i64) -> Res<Profile> {
    db.query_row(
        &format!("SELECT {PROFILE_COLS} FROM users WHERE id = ?1"),
        params![id],
        profile_from_row,
    )
    .map_err(err)
}

// ---------- Account ----------

#[tauri::command]
fn list_profiles(state: State<AppState>) -> Res<Vec<Profile>> {
    let db = state.db.lock().map_err(err)?;
    let mut stmt = db
        .prepare(&format!(
            "SELECT {PROFILE_COLS} FROM users ORDER BY COALESCE(last_login, created_at) DESC"
        ))
        .map_err(err)?;
    let rows = stmt.query_map([], profile_from_row).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

/// Ricorda (o dimentica) chi ha fatto l'accesso, così alla riapertura non serve rientrare.
fn remember_user(db: &Connection, id: Option<i64>) -> Res<()> {
    match id {
        Some(id) => db.execute(
            "INSERT INTO app_state(key, value) VALUES ('user', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![id.to_string()],
        ),
        None => db.execute("DELETE FROM app_state WHERE key = 'user'", []),
    }
    .map_err(err)?;
    Ok(())
}

/// L'utente ricordato, solo se esiste ancora.
fn remembered_user(db: &Connection) -> Option<i64> {
    let id: i64 = db
        .query_row("SELECT value FROM app_state WHERE key = 'user'", [], |r| r.get::<_, String>(0))
        .ok()?
        .parse()
        .ok()?;
    db.query_row("SELECT id FROM users WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .ok()?
}

#[tauri::command]
fn register(
    state: State<AppState>,
    username: String,
    display_name: String,
    password: String,
    avatar_color: String,
) -> Res<Profile> {
    let username = username.trim().to_string();
    let display_name = display_name.trim().to_string();
    validate_username(&username)?;
    validate_password(&password)?;
    let display_name = if display_name.is_empty() {
        username.clone()
    } else {
        display_name
    };
    let hash = hash_password(&password)?;
    let db = state.db.lock().map_err(err)?;
    let exists: Option<i64> = db
        .query_row(
            "SELECT id FROM users WHERE username = ?1",
            params![username],
            |r| r.get(0),
        )
        .optional()
        .map_err(err)?;
    if exists.is_some() {
        return Err("Questo nome utente è già usato su questo PC.".into());
    }
    let ts = now_ms();
    db.execute(
        "INSERT INTO users(username, display_name, password_hash, avatar_color, created_at, last_login) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        params![username, display_name, hash, avatar_color, ts],
    )
    .map_err(err)?;
    let id = db.last_insert_rowid();
    remember_user(&db, Some(id))?;
    *state.user.lock().map_err(err)? = Some(id);
    get_profile(&db, id)
}

#[tauri::command]
fn login(state: State<AppState>, username: String, password: String) -> Res<Profile> {
    let db = state.db.lock().map_err(err)?;
    let row: Option<(i64, String)> = db
        .query_row(
            "SELECT id, password_hash FROM users WHERE username = ?1",
            params![username.trim()],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(err)?;
    let wrong = || "Nome utente o password non corretti.".to_string();
    let (id, hash) = row.ok_or_else(wrong)?;
    if !verify_password(&password, &hash) {
        return Err(wrong());
    }
    db.execute(
        "UPDATE users SET last_login = ?1 WHERE id = ?2",
        params![now_ms(), id],
    )
    .map_err(err)?;
    remember_user(&db, Some(id))?;
    *state.user.lock().map_err(err)? = Some(id);
    get_profile(&db, id)
}

#[tauri::command]
fn logout(state: State<AppState>) -> Res<()> {
    remember_user(&*state.db.lock().map_err(err)?, None)?;
    *state.user.lock().map_err(err)? = None;
    Ok(())
}

#[tauri::command]
fn current_user(state: State<AppState>) -> Res<Option<Profile>> {
    let uid = *state.user.lock().map_err(err)?;
    match uid {
        Some(id) => {
            let db = state.db.lock().map_err(err)?;
            Ok(Some(get_profile(&db, id)?))
        }
        None => Ok(None),
    }
}

#[tauri::command]
fn update_profile(
    state: State<AppState>,
    display_name: String,
    avatar_color: String,
) -> Res<Profile> {
    let uid = current_uid(&state)?;
    let name = display_name.trim();
    if name.is_empty() {
        return Err("Il nome non può essere vuoto.".into());
    }
    let db = state.db.lock().map_err(err)?;
    db.execute(
        "UPDATE users SET display_name = ?1, avatar_color = ?2 WHERE id = ?3",
        params![name, avatar_color, uid],
    )
    .map_err(err)?;
    get_profile(&db, uid)
}

#[tauri::command]
fn change_password(
    state: State<AppState>,
    old_password: String,
    new_password: String,
) -> Res<()> {
    let uid = current_uid(&state)?;
    validate_password(&new_password)?;
    let db = state.db.lock().map_err(err)?;
    let hash: String = db
        .query_row(
            "SELECT password_hash FROM users WHERE id = ?1",
            params![uid],
            |r| r.get(0),
        )
        .map_err(err)?;
    if !verify_password(&old_password, &hash) {
        return Err("La password attuale non è corretta.".into());
    }
    let new_hash = hash_password(&new_password)?;
    db.execute(
        "UPDATE users SET password_hash = ?1 WHERE id = ?2",
        params![new_hash, uid],
    )
    .map_err(err)?;
    Ok(())
}

#[tauri::command]
fn delete_account(state: State<AppState>, password: String) -> Res<()> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    let hash: String = db
        .query_row(
            "SELECT password_hash FROM users WHERE id = ?1",
            params![uid],
            |r| r.get(0),
        )
        .map_err(err)?;
    if !verify_password(&password, &hash) {
        return Err("Password non corretta.".into());
    }
    db.execute("DELETE FROM users WHERE id = ?1", params![uid])
        .map_err(err)?;
    *state.user.lock().map_err(err)? = None;
    Ok(())
}

// ---------- Attività ----------

#[tauri::command]
fn list_tasks(state: State<AppState>) -> Res<Vec<Task>> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    let mut stmt = db
        .prepare(&format!(
            "SELECT {TASK_COLS} FROM tasks WHERE user_id = ?1 ORDER BY status DESC, created_at DESC"
        ))
        .map_err(err)?;
    let rows = stmt.query_map(params![uid], task_from_row).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

#[tauri::command]
fn save_task(state: State<AppState>, task: Task) -> Res<Task> {
    let uid = current_uid(&state)?;
    let title = task.title.trim().to_string();
    if title.is_empty() {
        return Err("Il titolo non può essere vuoto.".into());
    }
    let steps = serde_json::to_string(&task.steps).map_err(err)?;
    let priority = task.priority.clamp(1, 3);
    let estimate = task.estimate_min.clamp(5, 600);
    let due = task.due_date.filter(|d| !d.trim().is_empty());
    let completed_at = if task.status == "done" {
        Some(task.completed_at.unwrap_or_else(now_ms))
    } else {
        None
    };
    let db = state.db.lock().map_err(err)?;
    let id = match task.id {
        Some(id) => {
            let n = db
                .execute(
                    "UPDATE tasks SET title=?1, notes=?2, subject=?3, project=?4, priority=?5, due_date=?6, estimate_min=?7, energy=?8, steps=?9, status=?10, completed_at=?11 WHERE id=?12 AND user_id=?13",
                    params![title, task.notes, task.subject, task.project, priority, due, estimate, task.energy, steps, task.status, completed_at, id, uid],
                )
                .map_err(err)?;
            if n == 0 {
                return Err("Attività non trovata.".into());
            }
            id
        }
        None => {
            db.execute(
                "INSERT INTO tasks(user_id, title, notes, subject, project, priority, due_date, estimate_min, energy, steps, status, created_at, completed_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
                params![uid, title, task.notes, task.subject, task.project, priority, due, estimate, task.energy, steps, task.status, now_ms(), completed_at],
            )
            .map_err(err)?;
            db.last_insert_rowid()
        }
    };
    db.query_row(
        &format!("SELECT {TASK_COLS} FROM tasks WHERE id = ?1"),
        params![id],
        task_from_row,
    )
    .map_err(err)
}

#[tauri::command]
fn delete_task(state: State<AppState>, id: i64) -> Res<()> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    db.execute(
        "DELETE FROM tasks WHERE id = ?1 AND user_id = ?2",
        params![id, uid],
    )
    .map_err(err)?;
    Ok(())
}

// ---------- Brain dump ----------

#[tauri::command]
fn list_dumps(state: State<AppState>) -> Res<Vec<Dump>> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    let mut stmt = db
        .prepare("SELECT id, content, processed, created_at FROM dumps WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 200")
        .map_err(err)?;
    let rows = stmt
        .query_map(params![uid], |r| {
            Ok(Dump {
                id: r.get(0)?,
                content: r.get(1)?,
                processed: r.get::<_, i64>(2)? != 0,
                created_at: r.get(3)?,
            })
        })
        .map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

#[tauri::command]
fn add_dump(state: State<AppState>, content: String) -> Res<i64> {
    let uid = current_uid(&state)?;
    if content.trim().is_empty() {
        return Err("Scrivi qualcosa prima di salvare.".into());
    }
    let db = state.db.lock().map_err(err)?;
    db.execute(
        "INSERT INTO dumps(user_id, content, created_at) VALUES (?1, ?2, ?3)",
        params![uid, content, now_ms()],
    )
    .map_err(err)?;
    Ok(db.last_insert_rowid())
}

#[tauri::command]
fn set_dump_processed(state: State<AppState>, id: i64, processed: bool) -> Res<()> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    db.execute(
        "UPDATE dumps SET processed = ?1 WHERE id = ?2 AND user_id = ?3",
        params![processed as i64, id, uid],
    )
    .map_err(err)?;
    Ok(())
}

#[tauri::command]
fn delete_dump(state: State<AppState>, id: i64) -> Res<()> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    db.execute(
        "DELETE FROM dumps WHERE id = ?1 AND user_id = ?2",
        params![id, uid],
    )
    .map_err(err)?;
    Ok(())
}

// ---------- Sessioni di concentrazione ----------

#[tauri::command]
fn add_session(state: State<AppState>, session: Session) -> Res<i64> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    db.execute(
        "INSERT INTO sessions(user_id, task_id, task_title, minutes, completed, started_at, ended_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        params![uid, session.task_id, session.task_title, session.minutes.max(0), session.completed as i64, session.started_at, session.ended_at],
    )
    .map_err(err)?;
    Ok(db.last_insert_rowid())
}

#[tauri::command]
fn list_sessions(state: State<AppState>, since: i64) -> Res<Vec<Session>> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    let mut stmt = db
        .prepare("SELECT id, task_id, task_title, minutes, completed, started_at, ended_at FROM sessions WHERE user_id = ?1 AND started_at >= ?2 ORDER BY started_at DESC")
        .map_err(err)?;
    let rows = stmt
        .query_map(params![uid, since], |r| {
            Ok(Session {
                id: r.get(0)?,
                task_id: r.get(1)?,
                task_title: r.get(2)?,
                minutes: r.get(3)?,
                completed: r.get::<_, i64>(4)? != 0,
                started_at: r.get(5)?,
                ended_at: r.get(6)?,
            })
        })
        .map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

// ---------- Preferenze ----------

#[tauri::command]
fn get_settings(state: State<AppState>) -> Res<Option<String>> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    db.query_row(
        "SELECT data FROM settings WHERE user_id = ?1",
        params![uid],
        |r| r.get(0),
    )
    .optional()
    .map_err(err)
}

#[tauri::command]
fn save_settings(state: State<AppState>, data: String) -> Res<()> {
    let uid = current_uid(&state)?;
    serde_json::from_str::<serde_json::Value>(&data).map_err(err)?;
    let db = state.db.lock().map_err(err)?;
    db.execute(
        "INSERT INTO settings(user_id, data) VALUES (?1, ?2) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data",
        params![uid, data],
    )
    .map_err(err)?;
    Ok(())
}

// ---------- Backup / sincronizzazione cloud ----------

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    tasks: Vec<Task>,
    dumps: Vec<serde_json::Value>,
    sessions: Vec<Session>,
    settings: Option<String>,
    exported_at: i64,
}

#[tauri::command]
fn export_all(state: State<AppState>) -> Res<Snapshot> {
    let uid = current_uid(&state)?;
    let db = state.db.lock().map_err(err)?;
    let mut st = db
        .prepare(&format!("SELECT {TASK_COLS} FROM tasks WHERE user_id = ?1"))
        .map_err(err)?;
    let tasks = st
        .query_map(params![uid], task_from_row)
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    let mut st = db
        .prepare("SELECT content, processed, created_at FROM dumps WHERE user_id = ?1")
        .map_err(err)?;
    let dumps = st
        .query_map(params![uid], |r| {
            Ok(serde_json::json!({
                "content": r.get::<_, String>(0)?,
                "processed": r.get::<_, i64>(1)? != 0,
                "createdAt": r.get::<_, i64>(2)?,
            }))
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    let mut st = db
        .prepare("SELECT id, task_id, task_title, minutes, completed, started_at, ended_at FROM sessions WHERE user_id = ?1")
        .map_err(err)?;
    let sessions = st
        .query_map(params![uid], |r| {
            Ok(Session {
                id: r.get(0)?,
                task_id: r.get(1)?,
                task_title: r.get(2)?,
                minutes: r.get(3)?,
                completed: r.get::<_, i64>(4)? != 0,
                started_at: r.get(5)?,
                ended_at: r.get(6)?,
            })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    let settings: Option<String> = db
        .query_row("SELECT data FROM settings WHERE user_id = ?1", params![uid], |r| r.get(0))
        .optional()
        .map_err(err)?;
    Ok(Snapshot { tasks, dumps, sessions, settings, exported_at: now_ms() })
}

/// Sostituisce attività, pensieri e sessioni del profilo con quelli del backup.
/// Le impostazioni locali (tra cui l'accesso al cloud) restano quelle del PC.
#[tauri::command]
fn import_all(state: State<AppState>, snapshot: Snapshot) -> Res<()> {
    let uid = current_uid(&state)?;
    let mut db = state.db.lock().map_err(err)?;
    let tx = db.transaction().map_err(err)?;
    tx.execute("DELETE FROM sessions WHERE user_id = ?1", params![uid]).map_err(err)?;
    tx.execute("DELETE FROM tasks WHERE user_id = ?1", params![uid]).map_err(err)?;
    tx.execute("DELETE FROM dumps WHERE user_id = ?1", params![uid]).map_err(err)?;
    let mut id_map = std::collections::HashMap::new();
    for t in &snapshot.tasks {
        let steps = serde_json::to_string(&t.steps).map_err(err)?;
        tx.execute(
            "INSERT INTO tasks(user_id, title, notes, subject, project, priority, due_date, estimate_min, energy, steps, status, created_at, completed_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
            params![uid, t.title, t.notes, t.subject, t.project, t.priority, t.due_date, t.estimate_min, t.energy, steps, t.status, t.created_at, t.completed_at],
        )
        .map_err(err)?;
        if let Some(old) = t.id {
            id_map.insert(old, tx.last_insert_rowid());
        }
    }
    for d in &snapshot.dumps {
        tx.execute(
            "INSERT INTO dumps(user_id, content, processed, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![
                uid,
                d["content"].as_str().unwrap_or(""),
                d["processed"].as_bool().unwrap_or(false) as i64,
                d["createdAt"].as_i64().unwrap_or_else(now_ms)
            ],
        )
        .map_err(err)?;
    }
    for s in &snapshot.sessions {
        let task_id = s.task_id.and_then(|old| id_map.get(&old).copied());
        tx.execute(
            "INSERT INTO sessions(user_id, task_id, task_title, minutes, completed, started_at, ended_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
            params![uid, task_id, s.task_title, s.minutes, s.completed as i64, s.started_at, s.ended_at],
        )
        .map_err(err)?;
    }
    tx.commit().map_err(err)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_speech::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let conn = Connection::open(dir.join("focus.db"))?;
            conn.execute_batch("PRAGMA journal_mode = WAL;")?;
            conn.execute_batch(SCHEMA)?;
            let user = remembered_user(&conn);
            app.manage(AppState {
                db: Mutex::new(conn),
                user: Mutex::new(user),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_profiles,
            register,
            login,
            logout,
            current_user,
            update_profile,
            change_password,
            delete_account,
            list_tasks,
            save_task,
            delete_task,
            list_dumps,
            add_dump,
            set_dump_processed,
            delete_dump,
            add_session,
            list_sessions,
            get_settings,
            save_settings,
            export_all,
            import_all
        ])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di Focus");
}
