/** Client del server Focus (account online, ruoli, abbonamenti, funzioni Premium). */
import type { Session, Task } from "./api";

export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "https://focus-server-yhx2.onrender.com";

/**
 * Focus è gratis: tutte le funzioni sono sbloccate per tutti.
 * Per riattivare l'abbonamento a pagamento: compila con VITE_PAYMENTS=true e avvia il server con PAYMENTS_ENABLED=true.
 */
export const PAYMENTS_ENABLED = import.meta.env.VITE_PAYMENTS === "true";

export type Role ="free" | "premium" | "friends" | "founder";

export interface CloudUser {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  createdAt: number;
  entitlements: { premium: boolean; admin: boolean; features: string[] };
  subscription: {
    status: string;
    active: boolean;
    currentPeriodEnd: number | null;
    cancelAtPeriodEnd: boolean;
    amountCents: number;
  } | null;
}

export class CloudError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req<T>(path: string, token: string | null, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new CloudError(0, "Server Focus non raggiungibile. Controlla la connessione.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new CloudError(res.status, (data as { error?: string }).error ?? `Errore ${res.status}`);
  return data as T;
}

export const cloud = {
  health: () => req<{ ok: boolean; billing: boolean; testMode: boolean }>("/health", null),
  register: (username: string, displayName: string, password: string) =>
    req<{ token: string; user: CloudUser }>("/auth/register", null, { body: { username, displayName, password } }),
  login: (username: string, password: string) => req<{ token: string; user: CloudUser }>("/auth/login", null, { body: { username, password } }),
  logout: (t: string) => req<{ ok: true }>("/auth/logout", t, { body: {} }),
  me: (t: string) => req<{ user: CloudUser }>("/me", t),
  checkout: (t: string) => req<{ url: string }>("/billing/checkout", t, { body: {} }),
  portal: (t: string) => req<{ url: string }>("/billing/portal", t, { body: {} }),
  cancel: (t: string) => req<{ user: CloudUser }>("/billing/cancel", t, { body: {} }),
  resume: (t: string) => req<{ user: CloudUser }>("/billing/resume", t, { body: {} }),

  plan: (t: string, body: { tasks: Task[]; minutesPerDay: number[]; days?: number; maxBlock?: number }) => req<SmartPlan>("/premium/plan", t, { body }),
  insights: (t: string, body: { tasks: Task[]; sessions: Session[]; dailyGoal: number }) => req<Insights>("/premium/insights", t, { body }),
  studyPlan: (t: string, body: { subject: string; topics: string; examDate: string; minutesPerDay: number }) => req<StudyPlan>("/premium/study-plan", t, { body }),
  syncItems: (t: string, changes: { kind: string; key: string; data: unknown }[]) =>
    req<{ items: { kind: string; key: string; data: unknown }[]; serverTime: number }>("/sync/items", t, { body: { changes } }),
  pull: (t: string) => req<{ data: unknown; updatedAt: number | null }>("/sync", t),
  push: (t: string, data: unknown) => req<{ updatedAt: number }>("/sync", t, { method: "PUT", body: { data } }),

  adminUsers: (t: string, q: string) => req<{ users: (CloudUser & { lastSeen: number | null; storedRole: string })[] }>(`/admin/users?q=${encodeURIComponent(q)}`, t),
  adminSetRole: (t: string, id: number, role: "friends" | "free") => req<{ user: CloudUser }>(`/admin/users/${id}/role`, t, { body: { role } }),
  adminSubs: (t: string) => req<{ subscriptions: AdminSub[] }>("/admin/subscriptions", t),
  adminStats: (t: string) => req<AdminStats>("/admin/stats", t),
};

export interface PlanItem {
  taskId: number | null;
  title: string;
  subject: string;
  minutes: number;
  stepTitle: string | null;
  dueDate: string | null;
}
export interface SmartPlan {
  days: { date: string; weekday: string; capacity: number; used: number; items: PlanItem[] }[];
  unscheduled: { taskId: number | null; title: string; minutes: number }[];
  warnings: string[];
  totalPlanned: number;
}
export interface Insights {
  score: number;
  minutes: number;
  prevMinutes: number;
  sessions: number;
  completedSessions: number;
  interruptedSessions: number;
  completionRate: number;
  activeDays: number;
  goalDays: number;
  bestDay: { date: string; weekday: string; minutes: number };
  bestHour: number;
  perDay: { date: string; weekday: string; minutes: number; pomodoros: number }[];
  heatmap: number[][];
  tasksDone: number;
  tasksCreated: number;
  overdue: { id: number; title: string; dueDate: string }[];
  subjects: { name: string; minutes: number }[];
  tips: string[];
}
export interface StudyPlan {
  subject: string;
  examDate: string;
  days: { date: string; weekday: string; activities: { kind: string; title: string; minutes: number }[] }[];
  totalMinutes: number;
}
export interface AdminSub {
  id: string;
  userId: number;
  username: string;
  displayName: string;
  status: string;
  amountCents: number;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  updatedAt: number;
}
export interface AdminStats {
  users: { total: number; byRole: Record<Role, number>; signups30: number; active7: number };
  subscriptions: { active: number; pastDue: number; cancelling: number };
  revenue: { mrrCents: number; totalCents: number; last30Cents: number; failed30: number; months: { month: string; cents: number }[] };
  billing: { configured: boolean; testMode: boolean };
}

export const euro = (cents: number) => (cents / 100).toLocaleString("it-IT", { style: "currency", currency: "EUR" });

export const ROLE_INFO: Record<Role, { label: string; className: string }> = {
  free: { label: "Free", className: "bg-zinc-500/12 text-zinc-500 ring-zinc-500/25 dark:text-zinc-400" },
  premium: { label: "Premium", className: "bg-violet-500/12 text-violet-600 ring-violet-500/30 dark:text-violet-300" },
  friends: { label: "Friends", className: "bg-sky-500/12 text-sky-600 ring-sky-500/30 dark:text-sky-300" },
  founder: {
    label: "Founder",
    className: "bg-gradient-to-r from-amber-300/25 to-yellow-500/20 text-amber-700 ring-amber-500/40 dark:text-amber-300",
  },
};
