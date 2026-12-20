export const DAY = 86_400_000;

export function pad(n: number) {
  return n.toString().padStart(2, "0");
}

/** Data locale in formato YYYY-MM-DD. */
export function isoDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function startOfDay(d: Date = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function parseIso(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Giorni da oggi alla data (negativo = scaduta). */
export function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  return Math.round((parseIso(iso).getTime() - startOfDay().getTime()) / DAY);
}

const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MONTHS = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
];

export function weekdayName(d: Date) {
  return WEEKDAYS[d.getDay()];
}

export function longDate(d: Date = new Date()) {
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function dueLabel(iso: string | null): string {
  const n = daysUntil(iso);
  if (n === null || iso === null) return "";
  if (n < -1) return `Scaduta da ${-n} giorni`;
  if (n === -1) return "Scaduta ieri";
  if (n === 0) return "Oggi";
  if (n === 1) return "Domani";
  if (n < 7) return `${WEEKDAYS[parseIso(iso).getDay()][0].toUpperCase()}${WEEKDAYS[parseIso(iso).getDay()].slice(1)}`;
  const d = parseIso(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Buonanotte";
  if (h < 13) return "Buongiorno";
  if (h < 18) return "Buon pomeriggio";
  return "Buonasera";
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

export function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.round(diff / 60000);
  if (min < 1) return "adesso";
  if (min < 60) return `${min} min fa`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h fa`;
  const d = Math.round(h / 24);
  if (d === 1) return "ieri";
  return `${d} giorni fa`;
}
