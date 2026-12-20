export type Theme = "light" | "dark" | "system";
export type Accent = "indigo" | "violet" | "rose" | "emerald" | "amber" | "sky" | "mono";

export interface RecurringTask {
  id: string;
  title: string;
  subject: string;
  weekday: number; // 0 = domenica
  estimateMin: number;
  lastCreated: string | null; // YYYY-MM-DD
}

export interface Settings {
  theme: Theme;
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  longEvery: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  notifications: boolean;
  sound: boolean;
  dailyGoal: number; // pomodori al giorno
  defaultMinutes: number; // tempo disponibile di default per l'assistente
  // --- Account cloud ---
  cloudToken: string | null;
  lastSync: number | null;
  // --- Premium ---
  accent: Accent;
  minutesPerDay: number[]; // pianificazione: minuti di studio per giorno della settimana (0 = domenica)
  autoReschedule: boolean;
  autoStep: boolean;
  eveningSummary: boolean;
  summaryHour: number;
  lastSummary: string | null;
  lastReschedule: string | null;
  recurring: RecurringTask[];
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longEvery: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  notifications: true,
  sound: true,
  dailyGoal: 6,
  defaultMinutes: 60,
  cloudToken: null,
  lastSync: null,
  accent: "indigo",
  minutesPerDay: [60, 120, 120, 120, 120, 120, 90],
  autoReschedule: false,
  autoStep: false,
  eveningSummary: false,
  summaryHour: 21,
  lastSummary: null,
  lastReschedule: null,
  recurring: [],
};

export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function applyTheme(theme: Theme) {
  const dark =
    theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem("focus-theme", theme);
  } catch {
    /* ignora */
  }
}

/** Colori d'accento (Premium). [chiaro, scuro, morbido chiaro, morbido scuro] */
export const ACCENTS: Record<Accent, { name: string; light: string; dark: string; softLight: string; softDark: string }> = {
  indigo: { name: "Indaco", light: "#5b4ff0", dark: "#8b80ff", softLight: "#ecebff", softDark: "#221f3d" },
  violet: { name: "Viola", light: "#8b3ff0", dark: "#b38bff", softLight: "#f3eaff", softDark: "#2a1d3d" },
  rose: { name: "Rosa", light: "#e11d63", dark: "#fb7199", softLight: "#ffe9f0", softDark: "#3a1a26" },
  emerald: { name: "Smeraldo", light: "#059669", dark: "#34d399", softLight: "#e3f7ef", softDark: "#13302a" },
  amber: { name: "Ambra", light: "#d97706", dark: "#fbbf24", softLight: "#fff3dc", softDark: "#36290f" },
  sky: { name: "Cielo", light: "#0284c7", dark: "#38bdf8", softLight: "#e2f3fc", softDark: "#10283a" },
  mono: { name: "Grafite", light: "#27272a", dark: "#e4e4e7", softLight: "#ececee", softDark: "#26262b" },
};

export function applyAccent(accent: Accent) {
  const a = ACCENTS[accent] ?? ACCENTS.indigo;
  let el = document.getElementById("focus-accent") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "focus-accent";
    document.head.appendChild(el);
  }
  el.textContent =
    accent === "indigo"
      ? ""
      : `:root{--accent:${a.light};--accent-soft:${a.softLight}}.dark{--accent:${a.dark};--accent-soft:${a.softDark}}`;
}
