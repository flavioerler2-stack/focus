import type { Session, Task } from "./api";
import { addDays, DAY, isoDate, startOfDay, weekdayName } from "./dates";

export function sessionsOn(sessions: Session[], day: Date) {
  const s = startOfDay(day).getTime();
  return sessions.filter((x) => x.startedAt >= s && x.startedAt < s + DAY);
}

export function focusMinutes(sessions: Session[]) {
  return sessions.reduce((a, s) => a + s.minutes, 0);
}

export function pomodoros(sessions: Session[]) {
  return sessions.filter((s) => s.completed).length;
}

export function last7(sessions: Session[]) {
  const today = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    const list = sessionsOn(sessions, d);
    return {
      key: isoDate(d),
      label: weekdayName(d).slice(0, 3),
      minutes: focusMinutes(list),
      count: pomodoros(list),
      today: i === 6,
    };
  });
}

/** Giorni consecutivi (fino a oggi o ieri) con almeno una sessione completata. */
export function streak(sessions: Session[]) {
  const days = new Set(sessions.filter((s) => s.completed).map((s) => isoDate(new Date(s.startedAt))));
  let d = new Date();
  if (!days.has(isoDate(d))) d = addDays(d, -1);
  let n = 0;
  while (days.has(isoDate(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function doneOn(tasks: Task[], day: Date) {
  const s = startOfDay(day).getTime();
  return tasks.filter((t) => t.status === "done" && t.completedAt && t.completedAt >= s && t.completedAt < s + DAY);
}

export function todayTasks(tasks: Task[]) {
  const in2 = isoDate(addDays(new Date(), 2));
  return tasks
    .filter((t) => t.status !== "done" && ((t.dueDate && t.dueDate <= in2) || (!t.dueDate && t.priority === 1)))
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.priority - b.priority);
}

export function bySubject(sessions: Session[], tasks: Task[]) {
  const map = new Map<string, number>();
  for (const s of sessions) {
    const t = tasks.find((x) => x.id === s.taskId);
    const k = t?.subject || "Altro";
    map.set(k, (map.get(k) ?? 0) + s.minutes);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}
