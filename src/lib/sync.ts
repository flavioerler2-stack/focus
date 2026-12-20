/**
 * Sincronizzazione automatica tra dispositivi dello stesso account online.
 *
 * Ogni attività, pensiero e sessione ha una chiave stabile (il momento in cui è stato creato).
 * Si confronta lo stato attuale con quello dell'ultima sincronizzazione ("base") per capire
 * cosa è cambiato su questo dispositivo; il server applica le modifiche (vince l'ultima)
 * e restituisce lo stato completo, che poi viene applicato qui.
 */
import { api, type Session, type Snapshot, type Task } from "./api";
import { cloud } from "./cloud";
import { parseSettings, type Settings } from "./settings";

type Kind = "task" | "dump" | "session" | "prefs";
type Items = Map<string, { kind: Kind; key: string; data: unknown; json: string }>;

/** Preferenze uguali su tutti i dispositivi (le altre restano del singolo dispositivo). */
const SHARED_PREFS = [
  "theme",
  "focusMin",
  "shortBreakMin",
  "longBreakMin",
  "longEvery",
  "autoStartBreaks",
  "autoStartFocus",
  "dailyGoal",
  "defaultMinutes",
  "accent",
  "minutesPerDay",
  "autoReschedule",
  "autoStep",
  "eveningSummary",
  "summaryHour",
  "recurring",
] as const satisfies readonly (keyof Settings)[];

/** JSON con le chiavi in ordine, così lo stesso contenuto dà sempre la stessa stringa. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}

function add(items: Items, kind: Kind, baseKey: string, data: unknown) {
  let key = baseKey;
  for (let n = 2; items.has(`${kind}|${key}`); n++) key = `${baseKey}-${n}`;
  items.set(`${kind}|${key}`, { kind, key, data, json: canon(data) });
  return key;
}

function toItems(snap: Snapshot): Items {
  const items: Items = new Map();
  const taskKey = new Map<number, string>();
  for (const t of snap.tasks) {
    const { id, ...rest } = t;
    const k = add(items, "task", String(t.createdAt), rest);
    if (id != null) taskKey.set(id, k);
  }
  for (const d of snap.dumps) add(items, "dump", String(d.createdAt), d);
  for (const s of snap.sessions) {
    const { id: _id, taskId, ...rest } = s;
    add(items, "session", String(s.startedAt), { ...rest, taskKey: taskId != null ? (taskKey.get(taskId) ?? null) : null });
  }
  const st = parseSettings(snap.settings);
  const prefs: Record<string, unknown> = {};
  for (const k of SHARED_PREFS) prefs[k] = st[k];
  add(items, "prefs", "main", prefs);
  return items;
}

function sameItems(a: Items, b: Items) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k)?.json !== v.json) return false;
  return true;
}

/** Ricostruisce un backup completo a partire dagli elementi del server. */
function toSnapshot(items: Items, localSettings: string | null): Snapshot {
  const tasks: Task[] = [];
  const idOf = new Map<string, number>();
  const dumps: Snapshot["dumps"] = [];
  const sessions: Session[] = [];
  let prefs: Record<string, unknown> | null = null;
  for (const it of items.values()) if (it.kind === "task") {
    const id = tasks.length + 1;
    idOf.set(it.key, id);
    tasks.push({ ...(it.data as Omit<Task, "id">), id });
  }
  for (const it of items.values()) {
    if (it.kind === "dump") dumps.push(it.data as Snapshot["dumps"][number]);
    else if (it.kind === "session") {
      const { taskKey, ...rest } = it.data as Omit<Session, "id" | "taskId"> & { taskKey: string | null };
      sessions.push({ ...rest, id: null, taskId: taskKey ? (idOf.get(taskKey) ?? null) : null });
    } else if (it.kind === "prefs") prefs = it.data as Record<string, unknown>;
  }
  const settings = prefs ? JSON.stringify({ ...parseSettings(localSettings), ...(prefs as object) }) : localSettings;
  return { tasks, dumps, sessions, settings, exportedAt: Date.now() };
}

const baseKey = (cloudUserId: number, localUserId: number) => `focus-sync-base:${cloudUserId}:${localUserId}`;

function loadBase(k: string): Map<string, string> {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(k) ?? "{}") as Record<string, string>));
  } catch {
    return new Map();
  }
}
function saveBase(k: string, items: Items) {
  const o: Record<string, string> = {};
  for (const [key, v] of items) o[key] = v.json;
  localStorage.setItem(k, JSON.stringify(o));
}

export interface SyncResult {
  /** I dati di questo dispositivo sono stati aggiornati con quelli arrivati dal cloud. */
  changed: boolean;
  /** Mentre si sincronizzava è cambiato qualcosa qui: serve un altro giro. */
  again: boolean;
  pushed: number;
}

export async function syncNow(token: string, cloudUserId: number, localUserId: number): Promise<SyncResult> {
  const bk = baseKey(cloudUserId, localUserId);
  const base = loadBase(bk);
  const snap = await api.exportAll();
  const cur = toItems(snap);

  const changes: { kind: Kind; key: string; data: unknown }[] = [];
  for (const [k, v] of cur) if (base.get(k) !== v.json) changes.push({ kind: v.kind, key: v.key, data: v.data });
  for (const k of base.keys())
    if (!cur.has(k)) {
      const [kind, key] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)];
      changes.push({ kind: kind as Kind, key, data: null });
    }

  const r = await cloud.syncItems(token, changes);
  const remote: Items = new Map();
  for (const it of r.items) remote.set(`${it.kind}|${it.key}`, { kind: it.kind as Kind, key: it.key, data: it.data, json: canon(it.data) });

  if (sameItems(remote, cur)) {
    saveBase(bk, remote);
    return { changed: false, again: false, pushed: changes.length };
  }

  // Se nel frattempo qualcosa è cambiato su questo dispositivo, non si sovrascrive: si riprova.
  const now = toItems(await api.exportAll());
  if (!sameItems(now, cur)) return { changed: false, again: true, pushed: changes.length };

  const next = toSnapshot(remote, snap.settings);
  await api.importAll(next);
  if (next.settings && next.settings !== snap.settings) await api.saveSettings(next.settings);
  saveBase(bk, remote);
  return { changed: true, again: false, pushed: changes.length };
}

/** Dimentica lo stato di sincronizzazione (per esempio quando si scollega l'account). */
export function resetSync(cloudUserId: number, localUserId: number) {
  localStorage.removeItem(baseKey(cloudUserId, localUserId));
}
