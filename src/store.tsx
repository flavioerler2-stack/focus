import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, errorText, newTask, type Dump, type Profile, type Session, type Task } from "./lib/api";
import { cloud, CloudError, PAYMENTS_ENABLED, type CloudUser } from "./lib/cloud";
import { resetSync, syncNow } from "./lib/sync";
import { DAY, isoDate, startOfDay } from "./lib/dates";
import { chime, notify } from "./lib/notify";
import { applyAccent, applyTheme, DEFAULT_SETTINGS, parseSettings, type Settings } from "./lib/settings";

export type Page =
  | "dashboard" | "dump" | "tasks" | "assistant" | "focus" | "settings"
  | "planner" | "review" | "premium" | "admin";
export type TimerMode = "focus" | "short" | "long";

export interface TimerState {
  mode: TimerMode;
  running: boolean;
  endAt: number | null;
  remaining: number; // secondi (valido quando in pausa)
  total: number; // secondi della fase corrente
  taskId: number | null;
  stepId: string | null;
  cycle: number; // pomodori completati nel ciclo corrente
  startedAt: number | null;
}

interface Toast {
  id: number;
  text: string;
  tone: "ok" | "error" | "info";
}

interface AppCtx {
  user: Profile;
  setUser: (p: Profile | null) => void;
  page: Page;
  go: (p: Page) => void;
  tasks: Task[];
  sessions: Session[];
  dumps: Dump[];
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  saveTask: (t: Task) => Promise<Task | null>;
  deleteTask: (id: number) => Promise<void>;
  refreshDumps: () => Promise<void>;
  refreshSessions: () => Promise<void>;
  toast: (text: string, tone?: Toast["tone"]) => void;
  timer: TimerState;
  now: number;
  startFocus: (taskId: number | null, stepId?: string | null, minutes?: number) => void;
  setTimerTask: (taskId: number | null, stepId?: string | null) => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  resetTimer: () => void;
  skipPhase: () => void;
  setMode: (m: TimerMode) => void;
  immersive: boolean;
  setImmersive: (v: boolean) => void;
  // --- Account cloud e Premium ---
  cloudUser: CloudUser | null;
  cloudToken: string | null;
  cloudLoading: boolean;
  isPremium: boolean;
  isFounder: boolean;
  setCloud: (token: string, user: CloudUser) => Promise<void>;
  disconnectCloud: () => Promise<void>;
  refreshCloud: () => Promise<CloudUser | null>;
  reloadAll: () => Promise<void>;
  // --- Sincronizzazione automatica ---
  sync: SyncStatus;
  syncNow: () => Promise<void>;
}

export interface SyncStatus {
  state: "idle" | "syncing" | "ok" | "offline" | "error";
  last: number | null;
  error?: string;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp fuori da AppProvider");
  return c;
}

function phaseSeconds(mode: TimerMode, s: Settings) {
  return (mode === "focus" ? s.focusMin : mode === "short" ? s.shortBreakMin : s.longBreakMin) * 60;
}

export function AppProvider({
  user,
  setUser,
  children,
}: {
  user: Profile;
  setUser: (p: Profile | null) => void;
  children: ReactNode;
}) {
  const [page, setPage] = useState<Page>("dashboard");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [dumps, setDumps] = useState<Dump[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [now, setNow] = useState(Date.now());
  const [immersive, setImmersive] = useState(false);
  const [timer, setTimer] = useState<TimerState>({
    mode: "focus",
    running: false,
    endAt: null,
    remaining: DEFAULT_SETTINGS.focusMin * 60,
    total: DEFAULT_SETTINGS.focusMin * 60,
    taskId: null,
    stepId: null,
    cycle: 0,
    startedAt: null,
  });

  const toast = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const refreshSessions = useCallback(async () => {
    const since = startOfDay().getTime() - 60 * DAY;
    setSessions(await api.listSessions(since));
  }, []);

  const refreshDumps = useCallback(async () => {
    setDumps(await api.listDumps());
  }, []);

  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [cloudLoading, setCloudLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const fetchCloud = useCallback(async (token: string | null) => {
    if (!token) {
      setCloudUser(null);
      setCloudLoading(false);
      return null;
    }
    try {
      const { user: cu } = await cloud.me(token);
      setCloudUser(cu);
      return cu;
    } catch (e) {
      // Token scaduto: si scollega. Server irraggiungibile: si resta in modalità Free finché non torna.
      if (e instanceof CloudError && e.status === 401) {
        const next = { ...settingsRef.current, cloudToken: null };
        setSettings(next);
        await api.saveSettings(JSON.stringify(next)).catch(() => {});
      }
      setCloudUser(null);
      return null;
    } finally {
      setCloudLoading(false);
    }
  }, []);

  // Caricamento dei dati dell'utente
  const reloadAll = useCallback(async () => {
    try {
      const [t, s, d, raw] = await Promise.all([
        api.listTasks(),
        api.listSessions(startOfDay().getTime() - 60 * DAY),
        api.listDumps(),
        api.getSettings(),
      ]);
      setTasks(t);
      setSessions(s);
      setDumps(d);
      const st = parseSettings(raw);
      settingsRef.current = st;
      setSettings(st);
      applyTheme(st.theme);
      setTimer((tm) => (tm.startedAt ? tm : { ...tm, remaining: st.focusMin * 60, total: st.focusMin * 60 }));
      setLoaded(true);
      fetchCloud(st.cloudToken);
    } catch (e) {
      toast(errorText(e), "error");
    }
  }, [toast, fetchCloud]);

  useEffect(() => {
    reloadAll();
  }, [user.id, reloadAll]);

  // Tema "sistema": segue Windows
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = () => settings.theme === "system" && applyTheme("system");
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [settings.theme]);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = { ...settingsRef.current, ...patch };
      setSettings(next);
      if (patch.theme) applyTheme(patch.theme);
      // Aggiorna la durata del timer fermo se cambiano le durate
      setTimer((tm) =>
        tm.running || tm.startedAt
          ? tm
          : { ...tm, remaining: phaseSeconds(tm.mode, next), total: phaseSeconds(tm.mode, next) },
      );
      try {
        await api.saveSettings(JSON.stringify(next));
      } catch (e) {
        toast(errorText(e), "error");
      }
    },
    [toast],
  );

  // ---------- Account cloud / Premium ----------
  const isPremium = !PAYMENTS_ENABLED || Boolean(cloudUser?.entitlements.premium);
  const isFounder = cloudUser?.role === "founder";

  const setCloud = useCallback(
    async (token: string, cu: CloudUser) => {
      setCloudUser(cu);
      await updateSettings({ cloudToken: token });
    },
    [updateSettings],
  );

  const disconnectCloud = useCallback(async () => {
    const token = settingsRef.current.cloudToken;
    if (token) await cloud.logout(token).catch(() => {});
    if (cloudUserRef.current) resetSync(cloudUserRef.current.id, user.id);
    setCloudUser(null);
    await updateSettings({ cloudToken: null });
  }, [updateSettings]);

  const refreshCloud = useCallback(() => fetchCloud(settingsRef.current.cloudToken), [fetchCloud]);

  // Colore d'accento: solo Premium
  useEffect(() => {
    applyAccent(isPremium ? settings.accent : "indigo");
  }, [isPremium, settings.accent]);

  const saveTask = useCallback(
    async (t: Task) => {
      try {
        const saved = await api.saveTask(t);
        setTasks((list) => {
          const i = list.findIndex((x) => x.id === saved.id);
          if (i === -1) return [saved, ...list];
          const copy = list.slice();
          copy[i] = saved;
          return copy;
        });
        return saved;
      } catch (e) {
        toast(errorText(e), "error");
        return null;
      }
    },
    [toast],
  );

  const deleteTask = useCallback(
    async (id: number) => {
      try {
        await api.deleteTask(id);
        setTasks((l) => l.filter((t) => t.id !== id));
      } catch (e) {
        toast(errorText(e), "error");
      }
    },
    [toast],
  );

  // ---------- Automazioni personali (Premium) ----------
  const automationsRan = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || !isPremium) return;
    const today = isoDate();
    if (automationsRan.current === today) return;
    automationsRan.current = today;
    (async () => {
      const s = settingsRef.current;
      const patch: Partial<Settings> = {};
      if (s.autoReschedule && s.lastReschedule !== today) {
        const overdue = tasksRef.current.filter((t) => t.status !== "done" && t.dueDate && t.dueDate < today);
        for (const t of overdue) await saveTask({ ...t, dueDate: today });
        if (overdue.length) toast(`Automazione: ${overdue.length} attività scadute spostate a oggi`, "info");
        patch.lastReschedule = today;
      }
      const weekday = new Date().getDay();
      let created = 0;
      const recurring = s.recurring.map((r) => {
        if (r.weekday !== weekday || r.lastCreated === today) return r;
        created++;
        void saveTask(newTask({ title: r.title, subject: r.subject, estimateMin: r.estimateMin, dueDate: today, notes: "Attività ricorrente" }));
        return { ...r, lastCreated: today };
      });
      if (created) {
        patch.recurring = recurring;
        toast(`Automazione: ${created} attività ricorrenti create per oggi`, "info");
      }
      if (Object.keys(patch).length) await updateSettings(patch);
    })();
  }, [loaded, isPremium, saveTask, updateSettings, toast]);

  // Riepilogo serale (Premium)
  useEffect(() => {
    if (!isPremium) return;
    const id = setInterval(() => {
      const s = settingsRef.current;
      const today = isoDate();
      if (!s.eveningSummary || s.lastSummary === today || new Date().getHours() < s.summaryHour) return;
      const start = startOfDay().getTime();
      const done = tasksRef.current.filter((t) => t.status === "done" && (t.completedAt ?? 0) >= start).length;
      const open = tasksRef.current.filter((t) => t.status !== "done" && t.dueDate && t.dueDate <= isoDate(new Date(Date.now() + DAY))).length;
      notify("Il tuo riepilogo di oggi", `Hai completato ${done} attività. ${open ? `Per domani ne restano ${open}.` : "Domani sei libero!"} Buon riposo 🌙`);
      void updateSettings({ lastSummary: today });
    }, 60_000);
    return () => clearInterval(id);
  }, [isPremium, updateSettings]);

  // ---------- Timer ----------
  const timerRef = useRef(timer);
  timerRef.current = timer;
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const logFocus = useCallback(
    async (tm: TimerState, completed: boolean) => {
      if (!tm.startedAt) return;
      const elapsedSec = completed ? tm.total : tm.total - (tm.endAt ? (tm.endAt - Date.now()) / 1000 : tm.remaining);
      const minutes = Math.round(elapsedSec / 60);
      if (!completed && minutes < 1) return;
      const task = tasksRef.current.find((t) => t.id === tm.taskId);
      try {
        await api.addSession({
          id: null,
          taskId: tm.taskId,
          taskTitle: task?.title ?? "Sessione libera",
          minutes,
          completed,
          startedAt: tm.startedAt,
          endedAt: Date.now(),
        });
        await refreshSessions();
      } catch (e) {
        toast(errorText(e), "error");
      }
    },
    [refreshSessions, toast],
  );

  const premiumRef = useRef(isPremium);
  premiumRef.current = isPremium;

  const finishPhase = useCallback(async () => {
    let tm = timerRef.current;
    const s = settingsRef.current;
    if (tm.mode === "focus") {
      await logFocus(tm, true);
      // Automazione Premium: a fine pomodoro il passo corrente si segna come fatto
      let nextStepId = tm.stepId;
      const cur = tasksRef.current.find((t) => t.id === tm.taskId);
      if (premiumRef.current && s.autoStep && cur && cur.steps.length) {
        const stepId = tm.stepId ?? cur.steps.find((x) => !x.done)?.id;
        const steps = cur.steps.map((x) => (x.id === stepId ? { ...x, done: true } : x));
        const all = steps.every((x) => x.done);
        await saveTask({ ...cur, steps, status: all ? "done" : cur.status, completedAt: all ? Date.now() : cur.completedAt });
        nextStepId = steps.find((x) => !x.done)?.id ?? null;
      }
      tm = { ...tm, stepId: nextStepId };
      const cycle = tm.cycle + 1;
      const nextMode: TimerMode = cycle % s.longEvery === 0 ? "long" : "short";
      const secs = phaseSeconds(nextMode, s);
      const task = tasksRef.current.find((t) => t.id === tm.taskId);
      if (s.sound) chime("end");
      if (s.notifications)
        notify(
          "Pomodoro completato 🎉",
          `${task ? `“${task.title}”: ` : ""}ottimo lavoro! Ora ${nextMode === "long" ? "una pausa lunga" : "una pausa"} di ${secs / 60} minuti.`,
        );
      toast("Pomodoro completato! Fai una pausa.", "ok");
      setTimer({
        ...tm,
        mode: nextMode,
        cycle,
        total: secs,
        remaining: secs,
        running: s.autoStartBreaks,
        endAt: s.autoStartBreaks ? Date.now() + secs * 1000 : null,
        startedAt: s.autoStartBreaks ? Date.now() : null,
      });
    } else {
      const secs = phaseSeconds("focus", s);
      if (s.sound) chime("start");
      if (s.notifications) notify("Pausa finita", "Si riparte: una cosa alla volta.");
      setTimer({
        ...tm,
        mode: "focus",
        cycle: tm.mode === "long" ? 0 : tm.cycle,
        total: secs,
        remaining: secs,
        running: s.autoStartFocus,
        endAt: s.autoStartFocus ? Date.now() + secs * 1000 : null,
        startedAt: s.autoStartFocus ? Date.now() : null,
      });
    }
  }, [logFocus, toast]);

  // Tick: un solo intervallo, il tempo si basa su endAt (preciso anche se la finestra è in background)
  const finishing = useRef(false);
  useEffect(() => {
    const id = setInterval(() => {
      const n = Date.now();
      setNow(n);
      const tm = timerRef.current;
      if (tm.running && tm.endAt && n >= tm.endAt && !finishing.current) {
        finishing.current = true;
        finishPhase().finally(() => (finishing.current = false));
      }
    }, 250);
    return () => clearInterval(id);
  }, [finishPhase]);

  const startFocus = useCallback((taskId: number | null, stepId: string | null = null, minutes?: number) => {
    const s = settingsRef.current;
    const tm = timerRef.current;
    if (tm.mode === "focus" && tm.startedAt) void logFocus(tm, false);
    const secs = (minutes ?? s.focusMin) * 60;
    setTimer({
      ...tm,
      mode: "focus",
      taskId,
      stepId,
      total: secs,
      remaining: secs,
      running: true,
      endAt: Date.now() + secs * 1000,
      startedAt: Date.now(),
    });
    if (s.sound) chime("start");
    setPage("focus");
  }, [logFocus]);

  const setTimerTask = useCallback((taskId: number | null, stepId: string | null = null) => {
    setTimer((tm) => ({ ...tm, taskId, stepId }));
  }, []);

  const pauseTimer = useCallback(() => {
    setTimer((tm) =>
      tm.running && tm.endAt
        ? { ...tm, running: false, remaining: Math.max(0, (tm.endAt - Date.now()) / 1000), endAt: null }
        : tm,
    );
  }, []);

  const resumeTimer = useCallback(() => {
    setTimer((tm) =>
      tm.running
        ? tm
        : { ...tm, running: true, endAt: Date.now() + tm.remaining * 1000, startedAt: tm.startedAt ?? Date.now() },
    );
  }, []);

  const resetTimer = useCallback(() => {
    const tm = timerRef.current;
    if (tm.mode === "focus" && tm.startedAt) void logFocus(tm, false);
    const secs = phaseSeconds(tm.mode, settingsRef.current);
    setTimer({ ...tm, running: false, endAt: null, remaining: secs, total: secs, startedAt: null });
  }, [logFocus]);

  const skipPhase = useCallback(() => {
    const tm = timerRef.current;
    if (tm.mode === "focus") {
      if (tm.startedAt) void logFocus(tm, false);
      const s = settingsRef.current;
      const secs = phaseSeconds("short", s);
      setTimer({ ...tm, mode: "short", running: false, endAt: null, total: secs, remaining: secs, startedAt: null });
    } else {
      const secs = phaseSeconds("focus", settingsRef.current);
      setTimer({ ...tm, mode: "focus", running: false, endAt: null, total: secs, remaining: secs, startedAt: null });
    }
  }, [logFocus]);

  const setMode = useCallback((m: TimerMode) => {
    const tm = timerRef.current;
    if (tm.mode === "focus" && tm.startedAt) void logFocus(tm, false);
    const secs = phaseSeconds(m, settingsRef.current);
    setTimer({ ...tm, mode: m, running: false, endAt: null, total: secs, remaining: secs, startedAt: null });
  }, [logFocus]);

  // ---------- Sincronizzazione automatica con l'account online ----------
  const [sync, setSync] = useState<SyncStatus>({ state: "idle", last: null });
  const syncBusy = useRef(false);
  const syncAgain = useRef(false);
  const cloudUserRef = useRef(cloudUser);
  cloudUserRef.current = cloudUser;

  const runSync = useCallback(async (): Promise<void> => {
    const token = settingsRef.current.cloudToken;
    const cu = cloudUserRef.current;
    if (!token || !cu) return;
    if (syncBusy.current) {
      syncAgain.current = true;
      return;
    }
    syncBusy.current = true;
    setSync((s) => ({ ...s, state: "syncing" }));
    try {
      // L'attività del timer si ritrova dopo l'aggiornamento grazie alla sua data di creazione.
      const timerTaskCreated = tasksRef.current.find((t) => t.id === timerRef.current.taskId)?.createdAt ?? null;
      const r = await syncNow(token, cu.id, user.id);
      if (r.changed) {
        await reloadAll();
        if (timerTaskCreated !== null) {
          const fresh = await api.listTasks();
          const id = fresh.find((t) => t.createdAt === timerTaskCreated)?.id ?? null;
          setTimer((tm) => ({ ...tm, taskId: id }));
        }
      }
      if (r.again) syncAgain.current = true;
      setSync({ state: "ok", last: Date.now() });
    } catch (e) {
      const offline = e instanceof CloudError && e.status === 0;
      setSync((s) => ({ ...s, state: offline ? "offline" : "error", error: errorText(e) }));
    } finally {
      syncBusy.current = false;
      if (syncAgain.current) {
        syncAgain.current = false;
        setTimeout(() => void runSync(), 800);
      }
    }
  }, [reloadAll, user.id]);

  // All'accesso e quando cambia l'account
  useEffect(() => {
    if (loaded && cloudUser) void runSync();
  }, [loaded, cloudUser?.id, runSync]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dopo ogni modifica (con un attimo di attesa per raggruppare le modifiche vicine)
  const firstChange = useRef(true);
  useEffect(() => {
    if (!loaded || !cloudUserRef.current) return;
    if (firstChange.current) {
      firstChange.current = false;
      return;
    }
    const id = setTimeout(() => void runSync(), 2500);
    return () => clearTimeout(id);
  }, [tasks, dumps, sessions, settings, loaded, runSync]);

  // Ogni 30 secondi e quando si torna sull'app
  useEffect(() => {
    if (!cloudUser) return;
    const tick = () => document.visibilityState === "visible" && void runSync();
    const id = setInterval(tick, 30_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", tick);
    };
  }, [cloudUser, runSync]);

  const value = useMemo<AppCtx>(
    () => ({
      user, setUser, page, go: setPage, tasks, sessions, dumps, settings, updateSettings,
      saveTask, deleteTask, refreshDumps, refreshSessions, toast, timer, now,
      startFocus, setTimerTask, pauseTimer, resumeTimer, resetTimer, skipPhase, setMode,
      immersive, setImmersive,
      cloudUser, cloudToken: settings.cloudToken, cloudLoading, isPremium, isFounder,
      setCloud, disconnectCloud, refreshCloud, reloadAll, sync, syncNow: runSync,
    }),
    [user, setUser, page, tasks, sessions, dumps, settings, updateSettings, saveTask, deleteTask,
      refreshDumps, refreshSessions, toast, timer, now, startFocus, setTimerTask, pauseTimer,
      resumeTimer, resetTimer, skipPhase, setMode, immersive, cloudUser, cloudLoading, isPremium,
      isFounder, setCloud, disconnectCloud, refreshCloud, reloadAll, sync, runSync],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-5 bottom-5 z-[100] flex flex-col items-end gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`anim-fade-up pointer-events-auto rounded-xl border px-4 py-2.5 text-sm font-medium shadow-card backdrop-blur ${
              t.tone === "error"
                ? "border-danger/30 bg-surface text-danger"
                : "border-line bg-surface text-fg"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

/** Secondi rimanenti del timer in questo istante. */
export function timerLeft(t: TimerState, now: number): number {
  return t.running && t.endAt ? Math.max(0, (t.endAt - now) / 1000) : t.remaining;
}
