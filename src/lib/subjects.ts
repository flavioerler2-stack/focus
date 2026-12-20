export interface SubjectDef {
  name: string;
  color: string; // classe hue usata per pallini/badge
  keywords: string[];
}

export const SUBJECTS: SubjectDef[] = [
  { name: "Matematica", color: "#3b82f6", keywords: ["matematica", "mate", "algebra", "geometria", "equazion", "derivat", "integral", "funzion", "limiti", "disequazion", "trigonometria"] },
  { name: "Fisica", color: "#06b6d4", keywords: ["fisica", "cinematica", "dinamica", "termodinamica", "elettromagnet", "ottica"] },
  { name: "Italiano", color: "#ef4444", keywords: ["italiano", "tema", "analisi del testo", "dante", "manzoni", "leopardi", "petrarca", "boccaccio", "promessi sposi", "divina commedia", "letteratura", "verga", "pascoli", "ungaretti"] },
  { name: "Latino", color: "#b45309", keywords: ["latino", "versione", "cicerone", "seneca", "virgilio", "declinazion"] },
  { name: "Greco", color: "#a16207", keywords: ["greco", "omero", "platone"] },
  { name: "Storia", color: "#f59e0b", keywords: ["storia", "guerra", "rivoluzione", "risorgimento", "medioevo", "impero", "napoleone", "fascismo"] },
  { name: "Filosofia", color: "#8b5cf6", keywords: ["filosofia", "kant", "hegel", "aristotele", "socrate", "cartesio", "nietzsche", "schopenhauer", "marx"] },
  { name: "Inglese", color: "#ec4899", keywords: ["inglese", "english", "shakespeare", "essay", "vocabulary", "grammar", "phrasal"] },
  { name: "Scienze", color: "#22c55e", keywords: ["scienze", "biologia", "chimica", "cellula", "dna", "genetica", "molecol", "reazion", "geologia", "anatomia"] },
  { name: "Informatica", color: "#14b8a6", keywords: ["informatica", "programma", "codice", "python", "java", "algoritm", "database"] },
  { name: "Arte", color: "#e879f9", keywords: ["arte", "disegno", "storia dell'arte", "pittura", "rinascimento", "barocco"] },
  { name: "Geografia", color: "#84cc16", keywords: ["geografia", "cartina", "continente"] },
  { name: "Ed. fisica", color: "#f97316", keywords: ["educazione fisica", "palestra", "ed. fisica", "ginnastica"] },
];

const FALLBACK_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f43f5e", "#a855f7", "#eab308"];

export function subjectColor(name: string): string {
  if (!name) return "var(--muted)";
  const s = SUBJECTS.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (s) return s.color;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length];
}

export const AVATAR_COLORS: Record<string, string> = {
  indigo: "linear-gradient(135deg,#7c6cff,#4338ca)",
  rose: "linear-gradient(135deg,#fb7185,#be123c)",
  amber: "linear-gradient(135deg,#fbbf24,#d97706)",
  emerald: "linear-gradient(135deg,#34d399,#047857)",
  sky: "linear-gradient(135deg,#38bdf8,#0369a1)",
  slate: "linear-gradient(135deg,#94a3b8,#334155)",
};
