/**
 * Trasforma un testo libero (brain dump) in proposte di attività,
 * con euristiche locali: materia, progetto, priorità, scadenza, durata.
 */
import { addDays, daysUntil, isoDate } from "./dates";
import { SUBJECTS } from "./subjects";
import type { Energy, Priority, Task } from "./api";
import { newTask } from "./api";

export type DumpKind = "compito" | "idea" | "impegno" | "pensiero";

export interface Suggestion {
  key: string;
  include: boolean;
  kind: DumpKind;
  task: Task;
}

const WEEKDAY_MAP: Record<string, number> = {
  domenica: 0, lunedi: 1, lunedì: 1, martedi: 2, martedì: 2, mercoledi: 3, mercoledì: 3,
  giovedi: 4, giovedì: 4, venerdi: 5, venerdì: 5, sabato: 6,
};

const MONTH_MAP: Record<string, number> = {
  gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7,
  agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12,
};

function normalize(s: string) {
  return s.toLowerCase().normalize("NFC");
}

export function detectSubject(text: string, extra: string[] = []): string {
  const t = normalize(text);
  for (const name of extra) {
    if (name && t.includes(name.toLowerCase())) return name;
  }
  for (const s of SUBJECTS) {
    if (s.keywords.some((k) => new RegExp(`(^|[^a-zà-ù])${k}`, "i").test(t))) return s.name;
  }
  return "";
}

export function detectDate(text: string, today = new Date()): string | null {
  const t = normalize(text);
  if (/\bdopodomani\b/.test(t)) return isoDate(addDays(today, 2));
  if (/\bdomani\b/.test(t)) return isoDate(addDays(today, 1));
  if (/\b(oggi|stasera|entro sera)\b/.test(t)) return isoDate(today);
  if (/\bsettimana prossima\b|\bprossima settimana\b/.test(t)) return isoDate(addDays(today, 7));
  if (/\bfine settimana\b|\bweekend\b/.test(t)) {
    const diff = (6 - today.getDay() + 7) % 7 || 7;
    return isoDate(addDays(today, diff));
  }
  const tra = t.match(/\btra (\d{1,2}) giorni\b/);
  if (tra) return isoDate(addDays(today, Number(tra[1])));

  // "12/3", "12-03", "12/03/2027"
  const num = t.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/);
  if (num) {
    const d = Number(num[1]);
    const m = Number(num[2]);
    let y = num[3] ? Number(num[3]) : today.getFullYear();
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      let date = new Date(y, m - 1, d);
      if (!num[3] && date < addDays(today, -1)) date = new Date(y + 1, m - 1, d);
      return isoDate(date);
    }
  }
  // "12 marzo"
  const named = t.match(/\b(\d{1,2}) (gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b/);
  if (named) {
    let date = new Date(today.getFullYear(), MONTH_MAP[named[2]] - 1, Number(named[1]));
    if (date < addDays(today, -1)) date = new Date(today.getFullYear() + 1, date.getMonth(), date.getDate());
    return isoDate(date);
  }
  // "lunedì", "entro venerdì"
  for (const [name, wd] of Object.entries(WEEKDAY_MAP)) {
    if (new RegExp(`(^|\\s)${name}(\\s|$|[,.!?])`).test(t)) {
      let diff = (wd - today.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      return isoDate(addDays(today, diff));
    }
  }
  return null;
}

export function detectPriority(text: string, due: string | null): Priority {
  const t = normalize(text);
  if (/urgente|importantissim|subito|assolutamente|!!|\bverifica\b|interrogazion|\besame\b|compito in classe/.test(t)) return 1;
  if (due) {
    const days = daysUntil(due) ?? 99;
    if (days <= 1) return 1;
    if (days <= 4) return 2;
  }
  if (/\bimportante\b|\bdevo\b|\bbisogna\b|!/.test(t)) return 2;
  if (/\bmagari\b|\bprima o poi\b|\bse ho tempo\b|\bforse\b|\bun giorno\b/.test(t)) return 3;
  return 2;
}

export function estimateMinutes(text: string): number {
  const t = normalize(text);
  const explicit = t.match(/(\d{1,3})\s?(min|minuti|m)\b/);
  if (explicit) return Math.min(600, Math.max(5, Number(explicit[1])));
  const hours = t.match(/(\d(?:[.,]\d)?)\s?(h|ore|ora)\b/);
  if (hours) return Math.round(Number(hours[1].replace(",", ".")) * 60);
  if (/verifica|interrogazion|esame/.test(t)) return 120;
  if (/progetto|ricerca|tesina|presentazione/.test(t)) return 90;
  if (/\btema\b|saggio|relazione|riassunto|versione/.test(t)) return 60;
  if (/studiare|studio|ripass/.test(t)) return 60;
  if (/esercizi|problemi/.test(t)) return 45;
  if (/leggere|lettura|capitolo/.test(t)) return 30;
  if (/chiamare|scrivere a|mandare|inviare|email|mail|messaggio|comprare|prenotare|stampare/.test(t)) return 10;
  return 25;
}

function energyFor(minutes: number, priority: Priority, text: string): Energy {
  const t = normalize(text);
  if (/chiamare|mandare|email|mail|comprare|stampare|sistemare|ordinare/.test(t)) return "bassa";
  if (minutes >= 60 || /verifica|esame|tema|problemi|progetto/.test(t) || priority === 1) return "alta";
  if (minutes <= 15) return "bassa";
  return "media";
}

function detectKind(text: string): DumpKind {
  const t = normalize(text);
  if (/^(idea|e se|potrei|sarebbe bello|vorrei)/.test(t) || /\bidea\b/.test(t)) return "idea";
  if (/appuntamento|dentista|medico|allenamento|riunione|incontro|festa|compleanno|alle \d{1,2}/.test(t)) return "impegno";
  if (/^(mi sento|sono stanc|ho paura|non riesco|mi preoccupa|ansia)/.test(t)) return "pensiero";
  return "compito";
}

/** Ripulisce il titolo togliendo riferimenti temporali e tag. */
export function cleanTitle(text: string): string {
  let t = text
    .replace(/#[\p{L}\d_-]+/gu, "")
    .replace(/\b(entro|per|da fare per)?\s*(oggi|domani|dopodomani|stasera)\b/gi, "")
    .replace(/\b(entro|per)\s+(lunedì|lunedi|martedì|martedi|mercoledì|mercoledi|giovedì|giovedi|venerdì|venerdi|sabato|domenica)\b/gi, "")
    .replace(/\b(entro il|per il|il)\s+\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/gi, "")
    .replace(/!+/g, "")
    .replace(/\b(urgente)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/[,;:.\-–]+$/, "")
    .trim();
  if (!t) t = text.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Divide il testo in elementi: righe, elenchi puntati e frasi separate da ";". */
export function splitItems(text: string): string[] {
  return text
    .split(/\n|;|(?<=[.!?])\s+(?=[A-ZÀ-Ù])/)
    .map((l) => l.replace(/^\s*([-*•·]|\d+[.)]|\[ ?\])\s*/, "").trim())
    .filter((l) => l.length > 2);
}

export function parseDump(text: string, knownProjects: string[] = []): Suggestion[] {
  return splitItems(text).map((line, i) => {
    const due = detectDate(line);
    const priority = detectPriority(line, due);
    const estimate = estimateMinutes(line);
    const tag = line.match(/#([\p{L}\d_-]+)/u);
    let project = tag ? tag[1].replace(/[-_]/g, " ") : "";
    if (!project) {
      const known = knownProjects.find((p) => p && line.toLowerCase().includes(p.toLowerCase()));
      if (known) project = known;
    }
    const kind = detectKind(line);
    return {
      key: `${i}-${line.slice(0, 12)}`,
      include: kind !== "pensiero",
      kind,
      task: newTask({
        title: cleanTitle(line),
        subject: detectSubject(line),
        project: project ? project.charAt(0).toUpperCase() + project.slice(1) : "",
        priority,
        dueDate: due,
        estimateMin: estimate,
        energy: energyFor(estimate, priority, line),
        notes: kind === "idea" ? "Idea dal brain dump" : "",
      }),
    };
  });
}
