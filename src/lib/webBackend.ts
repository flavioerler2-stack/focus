/**
 * Versione web (iPhone, browser): sostituisce il backend Rust/SQLite di Tauri.
 * Stessi comandi e stesse regole, ma i dati stanno nella memoria del browser (localStorage)
 * del dispositivo. Le password sono salvate solo come hash PBKDF2-SHA256 con sale casuale.
 */

type Row = Record<string, any>;
interface WebUser extends Row {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  createdAt: number;
  lastLogin: number | null;
  hash: string;
  salt: string;
}
interface Db {
  nextId: number;
  users: WebUser[];
  tasks: Row[];
  dumps: Row[];
  sessions: Row[];
  settings: Record<string, string>;
}

const KEY = "focus-web-db";
const USER_KEY = "focus-web-user";
const ITER = 210_000;

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Db;
  } catch {
    /* dati illeggibili: si riparte */
  }
  return { nextId: 1, users: [], tasks: [], dumps: [], sessions: [], settings: {} };
}

let db = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const id = () => db.nextId++;
// Sempre crescente: due elementi creati di seguito non hanno mai lo stesso istante (serve alla sincronizzazione).
let lastNow = 0;
const now = () => (lastNow = Math.max(Date.now(), lastNow + 1));

function currentUid(): number {
  const v = Number(localStorage.getItem(USER_KEY));
  if (!v || !db.users.some((u) => u.id === v)) throw "Nessun utente connesso.";
  return v;
}

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, key, 256);
  return b64(bits);
}
async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: b64(salt), hash: await pbkdf2(password, salt) };
}
async function verify(u: WebUser, password: string) {
  const h = await pbkdf2(password, unb64(u.salt));
  // confronto a tempo costante
  let diff = h.length ^ u.hash.length;
  for (let i = 0; i < Math.min(h.length, u.hash.length); i++) diff |= h.charCodeAt(i) ^ u.hash.charCodeAt(i);
  return diff === 0;
}

function validateUsername(u: string) {
  const n = [...u].length;
  if (n < 3 || n > 32) throw "Il nome utente deve avere tra 3 e 32 caratteri.";
  if (!/^[\p{L}\p{N}_.-]+$/u.test(u)) throw "Il nome utente può contenere solo lettere, numeri, punto, trattino e _.";
}
function validatePassword(p: string) {
  if ([...p].length < 6) throw "La password deve avere almeno 6 caratteri.";
}

const profile = (u: WebUser) => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  avatarColor: u.avatarColor,
  createdAt: u.createdAt,
  lastLogin: u.lastLogin,
});
const strip = ({ userId: _u, ...rest }: Row) => rest;
const mine = (rows: Row[]) => {
  const uid = currentUid();
  return rows.filter((r) => r.userId === uid);
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Math.round(Number(v) || 0)));

const handlers: Record<string, (a: Row) => unknown> = {
  // ----- Account -----
  list_profiles: () =>
    [...db.users].sort((a, b) => (b.lastLogin ?? b.createdAt) - (a.lastLogin ?? a.createdAt)).map(profile),

  register: async ({ username, displayName, password, avatarColor }) => {
    const name = String(username ?? "").trim();
    validateUsername(name);
    validatePassword(String(password ?? ""));
    if (db.users.some((u) => u.username.toLowerCase() === name.toLowerCase())) throw "Questo nome utente è già usato su questo dispositivo.";
    const { hash, salt } = await hashPassword(password);
    const t = now();
    const u: WebUser = {
      id: id(),
      username: name,
      displayName: String(displayName ?? "").trim() || name,
      avatarColor: String(avatarColor ?? "#7c6cff"),
      createdAt: t,
      lastLogin: t,
      hash,
      salt,
    };
    db.users.push(u);
    save();
    localStorage.setItem(USER_KEY, String(u.id));
    return profile(u);
  },

  login: async ({ username, password }) => {
    const u = db.users.find((x) => x.username.toLowerCase() === String(username ?? "").trim().toLowerCase());
    if (!u || !(await verify(u, String(password ?? "")))) throw "Nome utente o password non corretti.";
    u.lastLogin = now();
    save();
    localStorage.setItem(USER_KEY, String(u.id));
    return profile(u);
  },

  logout: () => void localStorage.removeItem(USER_KEY),

  current_user: () => {
    try {
      const uid = currentUid();
      return profile(db.users.find((u) => u.id === uid)!);
    } catch {
      return null;
    }
  },

  update_profile: ({ displayName, avatarColor }) => {
    const u = db.users.find((x) => x.id === currentUid())!;
    const name = String(displayName ?? "").trim();
    if (!name) throw "Il nome non può essere vuoto.";
    u.displayName = name;
    u.avatarColor = String(avatarColor);
    save();
    return profile(u);
  },

  change_password: async ({ oldPassword, newPassword }) => {
    const u = db.users.find((x) => x.id === currentUid())!;
    validatePassword(String(newPassword ?? ""));
    if (!(await verify(u, String(oldPassword ?? "")))) throw "La password attuale non è corretta.";
    Object.assign(u, await hashPassword(newPassword));
    save();
  },

  delete_account: async ({ password }) => {
    const uid = currentUid();
    const u = db.users.find((x) => x.id === uid)!;
    if (!(await verify(u, String(password ?? "")))) throw "Password non corretta.";
    db.users = db.users.filter((x) => x.id !== uid);
    db.tasks = db.tasks.filter((x) => x.userId !== uid);
    db.dumps = db.dumps.filter((x) => x.userId !== uid);
    db.sessions = db.sessions.filter((x) => x.userId !== uid);
    delete db.settings[uid];
    save();
    localStorage.removeItem(USER_KEY);
  },

  // ----- Attività -----
  list_tasks: () => mine(db.tasks).map(strip),

  save_task: ({ task }) => {
    const uid = currentUid();
    const title = String(task.title ?? "").trim();
    if (!title) throw "Il titolo non può essere vuoto.";
    const clean: Row = {
      ...task,
      title,
      priority: clamp(task.priority, 1, 3),
      estimateMin: clamp(task.estimateMin, 5, 600),
      dueDate: task.dueDate && String(task.dueDate).trim() ? task.dueDate : null,
      completedAt: task.status === "done" ? (task.completedAt ?? now()) : null,
      userId: uid,
    };
    if (task.id != null) {
      const i = db.tasks.findIndex((t) => t.id === task.id && t.userId === uid);
      if (i < 0) throw "Attività non trovata.";
      clean.createdAt = db.tasks[i].createdAt;
      db.tasks[i] = clean;
    } else {
      clean.id = id();
      clean.createdAt = now();
      db.tasks.push(clean);
    }
    save();
    return strip(clean);
  },

  delete_task: ({ id: tid }) => {
    const uid = currentUid();
    db.tasks = db.tasks.filter((t) => !(t.id === tid && t.userId === uid));
    save();
  },

  // ----- Brain dump -----
  list_dumps: () =>
    mine(db.dumps)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 200)
      .map(strip),

  add_dump: ({ content }) => {
    if (!String(content ?? "").trim()) throw "Scrivi qualcosa prima di salvare.";
    const d = { id: id(), userId: currentUid(), content, processed: false, createdAt: now() };
    db.dumps.push(d);
    save();
    return d.id;
  },

  set_dump_processed: ({ id: did, processed }) => {
    const uid = currentUid();
    const d = db.dumps.find((x) => x.id === did && x.userId === uid);
    if (d) d.processed = Boolean(processed);
    save();
  },

  delete_dump: ({ id: did }) => {
    const uid = currentUid();
    db.dumps = db.dumps.filter((x) => !(x.id === did && x.userId === uid));
    save();
  },

  // ----- Sessioni -----
  add_session: ({ session }) => {
    const s = { ...session, id: id(), userId: currentUid(), minutes: Math.max(0, Number(session.minutes) || 0) };
    db.sessions.push(s);
    save();
    return s.id;
  },

  list_sessions: ({ since }) =>
    mine(db.sessions)
      .filter((s) => s.startedAt >= Number(since ?? 0))
      .sort((a, b) => b.startedAt - a.startedAt)
      .map(strip),

  // ----- Preferenze -----
  get_settings: () => db.settings[currentUid()] ?? null,
  save_settings: ({ data }) => {
    JSON.parse(String(data));
    db.settings[currentUid()] = String(data);
    save();
  },

  // ----- Backup -----
  export_all: () => ({
    tasks: mine(db.tasks).map(strip),
    dumps: mine(db.dumps).map((d) => ({ content: d.content, processed: d.processed, createdAt: d.createdAt })),
    sessions: mine(db.sessions).map(strip),
    settings: db.settings[currentUid()] ?? null,
    exportedAt: now(),
  }),

  import_all: ({ snapshot }) => {
    const uid = currentUid();
    db.tasks = db.tasks.filter((x) => x.userId !== uid);
    db.dumps = db.dumps.filter((x) => x.userId !== uid);
    db.sessions = db.sessions.filter((x) => x.userId !== uid);
    const map = new Map<number, number>();
    for (const t of snapshot.tasks ?? []) {
      const nid = id();
      if (t.id != null) map.set(t.id, nid);
      db.tasks.push({ ...t, id: nid, userId: uid });
    }
    for (const d of snapshot.dumps ?? [])
      db.dumps.push({ id: id(), userId: uid, content: d.content ?? "", processed: Boolean(d.processed), createdAt: d.createdAt ?? now() });
    for (const s of snapshot.sessions ?? [])
      db.sessions.push({ ...s, id: id(), userId: uid, taskId: s.taskId != null ? (map.get(s.taskId) ?? null) : null });
    save();
  },
};

/** Installa il backend web al posto di quello di Tauri. */
export function installWebBackend() {
  // Se un'altra scheda modifica i dati, si ricaricano.
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) db = load();
  });
  (window as any).__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
    transformCallback: (cb: unknown) => cb,
    invoke: async (cmd: string, args: Row = {}) => {
      const h = handlers[cmd];
      if (!h) throw `Funzione non disponibile nella versione web (${cmd}).`;
      return h(args);
    },
  };
  (window as any).__FOCUS_WEB__ = true;
}

export const isWeb = () => Boolean((window as any).__FOCUS_WEB__);
