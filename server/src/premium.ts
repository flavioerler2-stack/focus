/**
 * Funzioni Premium calcolate sul server (accessibili solo con ruolo Premium/Friends/Founder).
 * Tutto è logica locale/euristica: nessuna API a pagamento esterna.
 */

export interface PTask {
  id: number | null;
  title: string;
  subject?: string;
  priority: number;
  dueDate: string | null;
  estimateMin: number;
  energy?: string;
  status: string;
  steps?: { id: string; title: string; minutes: number; done: boolean }[];
  completedAt?: number | null;
  createdAt?: number;
}

export interface PSession {
  taskId: number | null;
  taskTitle?: string;
  minutes: number;
  completed: boolean;
  startedAt: number;
}

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

function clampInt(v: unknown, min: number, max: number, def: number) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : def;
}

// ---------- Pianificazione intelligente ----------

export interface PlanInput {
  tasks: PTask[];
  minutesPerDay: number[]; // 7 valori, indice = giorno della settimana (0 = domenica)
  startDate?: string;
  days?: number;
  maxBlock?: number;
}

export interface PlanItem {
  taskId: number | null;
  title: string;
  subject: string;
  minutes: number;
  stepTitle: string | null;
  dueDate: string | null;
}

export function smartPlan(input: PlanInput) {
  const days = clampInt(input.days, 1, 28, 7);
  const maxBlock = clampInt(input.maxBlock, 15, 120, 50);
  const caps = Array.from({ length: 7 }, (_, i) => clampInt(input.minutesPerDay?.[i], 0, 720, 90));
  const start = input.startDate ? parseIso(input.startDate) : startOfDay(new Date());

  type Work = { task: PTask; chunks: { title: string | null; minutes: number }[]; due: string | null };
  const work: Work[] = (input.tasks ?? [])
    .filter((t) => t.status !== "done")
    .map((t) => {
      const open = (t.steps ?? []).filter((s) => !s.done);
      const chunks = open.length
        ? open.map((s) => ({ title: s.title, minutes: Math.max(5, s.minutes || 10) }))
        : [{ title: null, minutes: Math.max(5, t.estimateMin || 30) }];
      return { task: t, chunks, due: t.dueDate };
    })
    // Earliest-deadline-first, poi priorità
    .sort((a, b) => (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31") || a.task.priority - b.task.priority);

  const plan = Array.from({ length: days }, (_, i) => {
    const d = addDays(start, i);
    return { date: iso(d), weekday: WEEKDAYS[d.getDay()], capacity: caps[d.getDay()], used: 0, items: [] as PlanItem[] };
  });
  const warnings: string[] = [];
  const unscheduled: { taskId: number | null; title: string; minutes: number }[] = [];

  for (const w of work) {
    for (const chunk of w.chunks) {
      let left = chunk.minutes;
      for (const day of plan) {
        if (left <= 0) break;
        if (w.due && day.date > w.due) break;
        const free = day.capacity - day.used;
        if (free < 10) continue;
        // Non più di maxBlock minuti della stessa attività in un giorno, per alternare le materie.
        const already = day.items.filter((i) => i.taskId === w.task.id).reduce((a, i) => a + i.minutes, 0);
        const room = Math.min(free, maxBlock - already);
        if (room < 10) continue;
        const take = Math.min(left, room);
        day.items.push({ taskId: w.task.id, title: w.task.title, subject: w.task.subject ?? "", minutes: take, stepTitle: chunk.title, dueDate: w.due });
        day.used += take;
        left -= take;
      }
      if (left > 0) {
        unscheduled.push({ taskId: w.task.id, title: chunk.title ? `${w.task.title} · ${chunk.title}` : w.task.title, minutes: left });
      }
    }
  }
  const late = new Set(unscheduled.filter((u) => work.find((w) => w.task.id === u.taskId)?.due).map((u) => u.title.split(" · ")[0]));
  for (const t of late) warnings.push(`“${t}” non ci sta prima della scadenza: aumenta il tempo giornaliero o riduci il lavoro.`);
  const overloaded = plan.filter((d) => d.capacity > 0 && d.used / d.capacity > 0.9).length;
  if (overloaded >= 3) warnings.push(`${overloaded} giorni sono pieni oltre il 90%: lascia spazio agli imprevisti.`);

  return {
    days: plan.map(({ date, weekday, capacity, used, items }) => ({ date, weekday, capacity, used, items })),
    unscheduled,
    warnings,
    totalPlanned: plan.reduce((a, d) => a + d.used, 0),
  };
}

// ---------- Analisi settimanale ----------

export function weeklyInsights(input: { tasks: PTask[]; sessions: PSession[]; dailyGoal?: number; now?: number }) {
  const nowMs = input.now ?? Date.now();
  const today = startOfDay(new Date(nowMs));
  const weekStart = addDays(today, -6).getTime();
  const prevStart = addDays(today, -13).getTime();
  const sessions = input.sessions ?? [];
  const tasks = input.tasks ?? [];
  const goal = clampInt(input.dailyGoal, 1, 30, 6);

  const thisWeek = sessions.filter((s) => s.startedAt >= weekStart);
  const lastWeek = sessions.filter((s) => s.startedAt >= prevStart && s.startedAt < weekStart);
  const sum = (l: PSession[]) => l.reduce((a, s) => a + s.minutes, 0);
  const minutes = sum(thisWeek);
  const prevMinutes = sum(lastWeek);
  const completed = thisWeek.filter((s) => s.completed).length;
  const interrupted = thisWeek.length - completed;

  // Ore migliori (minuti di focus per fascia oraria) e mappa giorno×ora
  const byHour = Array(24).fill(0) as number[];
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const s of sessions.filter((x) => x.startedAt >= addDays(today, -27).getTime())) {
    const d = new Date(s.startedAt);
    byHour[d.getHours()] += s.minutes;
    heat[d.getDay()][d.getHours()] += s.minutes;
  }
  let bestHour = -1;
  let bestVal = 0;
  for (let h = 0; h < 24; h++) {
    const v = byHour[h] + (byHour[h + 1] ?? 0);
    if (v > bestVal) {
      bestVal = v;
      bestHour = h;
    }
  }

  const perDay = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    const s = d.getTime();
    const list = sessions.filter((x) => x.startedAt >= s && x.startedAt < s + DAY);
    return { date: iso(d), weekday: WEEKDAYS[d.getDay()], minutes: sum(list), pomodoros: list.filter((x) => x.completed).length };
  });
  const activeDays = perDay.filter((d) => d.minutes > 0).length;
  const goalDays = perDay.filter((d) => d.pomodoros >= goal).length;
  const bestDay = [...perDay].sort((a, b) => b.minutes - a.minutes)[0];

  const doneThisWeek = tasks.filter((t) => t.status === "done" && (t.completedAt ?? 0) >= weekStart);
  const todayIso = iso(today);
  const overdue = tasks.filter((t) => t.status !== "done" && t.dueDate && t.dueDate < todayIso);
  const createdThisWeek = tasks.filter((t) => (t.createdAt ?? 0) >= weekStart).length;

  const subjects = new Map<string, number>();
  for (const s of thisWeek) {
    const t = tasks.find((x) => x.id === s.taskId);
    const k = t?.subject || "Altro";
    subjects.set(k, (subjects.get(k) ?? 0) + s.minutes);
  }

  const completionRate = thisWeek.length ? completed / thisWeek.length : 0;
  // Punteggio 0-100: costanza, obiettivo, completamento sessioni, attività chiuse, scadenze rispettate
  const score = Math.round(
    (activeDays / 7) * 30 +
      Math.min(1, goalDays / 5) * 20 +
      completionRate * 20 +
      Math.min(1, doneThisWeek.length / Math.max(3, createdThisWeek)) * 20 +
      (overdue.length === 0 ? 10 : Math.max(0, 10 - overdue.length * 3)),
  );

  const tips: string[] = [];
  if (prevMinutes > 0) {
    const delta = Math.round(((minutes - prevMinutes) / prevMinutes) * 100);
    tips.push(delta >= 0 ? `Hai fatto il ${delta}% di focus in più rispetto alla settimana scorsa. Continua così!` : `Questa settimana hai fatto il ${-delta}% di focus in meno. Prova a fissare un orario fisso per iniziare.`);
  }
  if (bestHour >= 0) tips.push(`Ti concentri meglio tra le ${bestHour}:00 e le ${bestHour + 2}:00: metti lì le attività più difficili.`);
  if (interrupted >= 3 && completionRate < 0.7) tips.push("Molte sessioni interrotte: prova pomodori più corti (15-20 minuti) e tieni il telefono in un'altra stanza.");
  if (overdue.length) tips.push(`Hai ${overdue.length} attività scadute: decidi oggi se farle, spostarle o eliminarle.`);
  if (activeDays <= 3) tips.push("Studiare un po' ogni giorno funziona meglio di poche sessioni lunghe: punta a 5 giorni su 7.");
  const top = [...subjects.entries()].sort((a, b) => b[1] - a[1]);
  if (top.length >= 2 && top[0][1] > 3 * top[top.length - 1][1]) tips.push(`Hai dedicato molto tempo a ${top[0][0]}: ricordati anche di ${top[top.length - 1][0]}.`);
  if (!tips.length) tips.push("Settimana equilibrata. Mantieni il ritmo e premiati per i progressi!");

  return {
    score,
    minutes,
    prevMinutes,
    sessions: thisWeek.length,
    completedSessions: completed,
    interruptedSessions: interrupted,
    completionRate,
    activeDays,
    goalDays,
    bestDay,
    bestHour,
    perDay,
    heatmap: heat,
    tasksDone: doneThisWeek.length,
    tasksCreated: createdThisWeek,
    overdue: overdue.map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate })),
    subjects: top.map(([name, m]) => ({ name, minutes: m })),
    tips,
  };
}

// ---------- Coach di studio (piano verso una verifica) ----------

export function studyPlan(input: { subject?: string; topics: string[] | string; examDate: string; minutesPerDay?: number; startDate?: string }) {
  const topics = (Array.isArray(input.topics) ? input.topics : String(input.topics ?? "").split(/\n|,|;/))
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 30);
  if (!topics.length) throw new Error("Indica almeno un argomento.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.examDate ?? "")) throw new Error("Data della verifica non valida.");
  const start = input.startDate ? parseIso(input.startDate) : startOfDay(new Date());
  const exam = parseIso(input.examDate);
  const totalDays = Math.round((exam.getTime() - start.getTime()) / DAY);
  if (totalDays < 1) throw new Error("La verifica deve essere almeno domani.");
  const perDay = clampInt(input.minutesPerDay, 15, 300, 60);
  const subject = (input.subject ?? "").trim();

  type Act = { kind: "studio" | "ripasso" | "esercizi" | "simulazione" | "riposo"; title: string; minutes: number };
  const days: { date: string; weekday: string; activities: Act[] }[] = [];
  for (let i = 0; i < totalDays; i++) {
    const d = addDays(start, i);
    days.push({ date: iso(d), weekday: WEEKDAYS[d.getDay()], activities: [] });
  }
  // Ultimo giorno prima della verifica: simulazione + ripasso leggero
  const lastIdx = days.length - 1;
  const learnDays = Math.max(1, lastIdx);
  const perLearnDay = Math.ceil(topics.length / learnDays);

  topics.forEach((topic, i) => {
    const di = Math.min(learnDays - 1, Math.floor(i / perLearnDay));
    const studyMin = Math.max(15, Math.round((perDay * 0.6) / perLearnDay / 5) * 5);
    days[di].activities.push({ kind: "studio", title: `Studia: ${topic} (schema + domande)`, minutes: studyMin });
    // Ripetizione dilazionata: +1, +3, +7 giorni
    for (const gap of [1, 3, 7]) {
      const ri = di + gap;
      if (ri < lastIdx) days[ri].activities.push({ kind: "ripasso", title: `Ripasso attivo: ${topic}`, minutes: 10 });
    }
  });
  for (let i = 0; i < lastIdx; i++) {
    const used = days[i].activities.reduce((a, x) => a + x.minutes, 0);
    if (used < perDay - 10 && i > 0) days[i].activities.push({ kind: "esercizi", title: `Esercizi misti${subject ? ` di ${subject}` : ""}`, minutes: Math.min(30, perDay - used) });
  }
  days[lastIdx].activities.push(
    { kind: "simulazione", title: "Simula la verifica a tempo", minutes: Math.min(60, perDay) },
    { kind: "ripasso", title: "Ripasso dei punti deboli emersi", minutes: 15 },
    { kind: "riposo", title: "Prepara lo zaino e dormi bene 😴", minutes: 5 },
  );
  return {
    subject,
    examDate: input.examDate,
    days,
    totalMinutes: days.reduce((a, d) => a + d.activities.reduce((b, x) => b + x.minutes, 0), 0),
  };
}
