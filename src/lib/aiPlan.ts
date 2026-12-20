/**
 * Piani di studio dalle fonti, con l'AI (facoltativo).
 * - Gemini: Focus manda le fonti direttamente a Google con la chiave dell'utente
 *   (la chiave resta su questo dispositivo, non passa dal server di Focus).
 * - NotebookLM: Focus prepara la richiesta, l'utente la incolla in NotebookLM e
 *   incolla qui la risposta.
 * Entrambi restituiscono lo stesso formato, controllato da `parsePlanText`.
 */
import { openUrl as tauriOpen } from "@tauri-apps/plugin-opener";

export type ActKind = "studio" | "ripasso" | "esercizi" | "simulazione" | "riposo";
export interface PlanAct {
  kind: ActKind;
  title: string;
  minutes: number;
  source?: string;
}
export interface PlanDay {
  date: string;
  weekday: string;
  activities: PlanAct[];
}
export interface SourcePlan {
  subject: string;
  examDate: string;
  days: PlanDay[];
  totalMinutes: number;
  topics?: string[];
}

export interface PlanRequest {
  subject: string;
  examDate: string; // YYYY-MM-DD
  minutesPerDay: number;
  notes?: string; // cosa chiede il prof, argomenti, ecc.
  startDate?: string;
}

const KINDS: ActKind[] = ["studio", "ripasso", "esercizi", "simulazione", "riposo"];
const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const today = () => iso(new Date());

export function openExternal(url: string) {
  return (window as any).__FOCUS_WEB__ ? Promise.resolve(void window.open(url, "_blank", "noopener")) : tauriOpen(url);
}

// ---------------- Impostazioni (solo su questo dispositivo) ----------------

const KEY = "focus-gemini-key";
const MODEL = "focus-gemini-model";
export const DEFAULT_MODEL = "gemini-flash-latest";

export const gemini = {
  key: () => localStorage.getItem(KEY) ?? "",
  setKey: (k: string) => (k.trim() ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY)),
  model: () => localStorage.getItem(MODEL) || DEFAULT_MODEL,
  setModel: (m: string) => (m.trim() ? localStorage.setItem(MODEL, m.trim()) : localStorage.removeItem(MODEL)),
  enabled: () => Boolean(localStorage.getItem(KEY)),
};

// ---------------- Richiesta ----------------

function checkRequest(r: PlanRequest) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.examDate)) throw new Error("Data della verifica non valida.");
  const start = r.startDate ?? today();
  const days = Math.round((parseIso(r.examDate).getTime() - parseIso(start).getTime()) / DAY);
  if (days < 1) throw new Error("La verifica deve essere almeno domani.");
  if (days > 60) throw new Error("Scegli una verifica entro 60 giorni.");
  return { start, days };
}

/** Il testo da dare all'AI (Gemini o NotebookLM). */
export function buildPrompt(r: PlanRequest): string {
  const { start, days } = checkRequest(r);
  const last = iso(new Date(parseIso(r.examDate).getTime() - DAY));
  return [
    `Sei un tutor di studio per uno studente delle superiori. Usa SOLO le fonti che ti ho dato.`,
    `Crea un piano di studio per la verifica di ${r.subject || "questa materia"} del ${r.examDate}.`,
    `- Il piano va dal ${start} al ${last} (${days} giorni). Non mettere attività nel giorno della verifica.`,
    `- Al massimo ${r.minutesPerDay} minuti di studio al giorno.`,
    `- Dividi le fonti in argomenti PRECISI (capitoli, paragrafi, concetti, formule), con le pagine o la sezione se le trovi.`,
    `- Studia ogni argomento una volta e poi ripassalo dopo circa 1, 3 e 7 giorni (ripasso attivo: domande, schemi, ripetere a voce).`,
    `- Alterna argomenti diversi, metti esercizi dove servono, e il giorno prima della verifica una simulazione a tempo e un ripasso dei punti deboli.`,
    r.notes?.trim() ? `- Indicazioni dello studente o del professore: ${r.notes.trim()}` : "",
    ``,
    `Rispondi SOLO con un JSON valido, senza testo prima o dopo e senza numeri di citazione, in questo formato:`,
    `{"subject":"${r.subject}","topics":["argomento 1","argomento 2"],"days":[{"date":"AAAA-MM-GG","activities":[{"kind":"studio|ripasso|esercizi|simulazione|riposo","title":"cosa fare, preciso","minutes":30,"source":"dove si trova (pagine, capitolo, file)"}]}]}`,
    `I titoli devono essere in italiano, brevi (massimo 100 caratteri) e concreti, per esempio "Studia: cause della Rivoluzione francese (crisi finanziaria, Terzo Stato)".`,
  ]
    .filter((l) => l !== "")
    .join("\n");
}

// ---------------- Lettura della risposta ----------------

/** Legge il piano scritto dall'AI e lo rende sicuro (date, minuti, tipi). */
export function parsePlanText(text: string, r: PlanRequest): SourcePlan {
  const { start } = checkRequest(r);
  let t = String(text ?? "").trim();
  t = t.replace(/```(?:json)?/gi, "");
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("Nella risposta non trovo il piano. Copia tutta la risposta, comprese le parentesi { }.");
  let raw: any;
  const body = t.slice(a, b + 1);
  try {
    raw = JSON.parse(body);
  } catch {
    try {
      // NotebookLM a volte aggiunge le citazioni [1] o [1, 2] fuori dalle virgolette.
      raw = JSON.parse(body.replace(/\s*\[\d+(?:\s*[,–-]\s*\d+)*\](?=\s*[,}\]])/g, ""));
    } catch {
      throw new Error("La risposta non è nel formato giusto. Riprova chiedendo di rispondere solo con il JSON.");
    }
  }
  const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const byDate = new Map<string, PlanAct[]>();
  for (const d of Array.isArray(raw?.days) ? raw.days : []) {
    const date = str(d?.date, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < start || date >= r.examDate) continue;
    const list = byDate.get(date) ?? [];
    for (const x of Array.isArray(d?.activities) ? d.activities : []) {
      const title = str(x?.title, 140);
      if (!title) continue;
      const kind: ActKind = KINDS.includes(x?.kind) ? x.kind : "studio";
      const minutes = Math.max(5, Math.min(240, Math.round(Number(x?.minutes) || 20)));
      const source = str(x?.source, 120) || undefined;
      list.push({ kind, title, minutes, source });
    }
    byDate.set(date, list);
  }
  if (![...byDate.values()].some((l) => l.length)) throw new Error("Il piano è vuoto o le date non sono tra oggi e la verifica.");
  const days: PlanDay[] = [];
  for (let d = parseIso(start); iso(d) < r.examDate; d = new Date(d.getTime() + DAY)) {
    days.push({ date: iso(d), weekday: WEEKDAYS[d.getDay()], activities: byDate.get(iso(d)) ?? [] });
  }
  const topics = Array.isArray(raw?.topics) ? raw.topics.map((x: unknown) => str(x, 120)).filter(Boolean).slice(0, 40) : undefined;
  return {
    subject: str(raw?.subject, 60) || r.subject,
    examDate: r.examDate,
    days,
    topics,
    totalMinutes: days.reduce((s, d) => s + d.activities.reduce((m, x) => m + x.minutes, 0), 0),
  };
}

// ---------------- Gemini ----------------

export interface SourceFile {
  name: string;
  mimeType: string;
  data?: string; // base64 (PDF, immagini)
  text?: string; // file di testo
  size: number;
}

export const MAX_SOURCES_BYTES = 15 * 1024 * 1024;
const BINARY = /^(application\/pdf|image\/(png|jpe?g|webp|heic|heif))$/;

/** Legge un file scelto dall'utente come fonte per Gemini. */
export async function readSource(file: File): Promise<SourceFile> {
  const type = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "text/plain");
  if (BINARY.test(type)) {
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { name: file.name, mimeType: type, data: btoa(bin), size: file.size };
  }
  if (type.startsWith("text/") || /\.(txt|md|csv)$/i.test(file.name)) {
    return { name: file.name, mimeType: "text/plain", text: (await file.text()).slice(0, 400_000), size: file.size };
  }
  throw new Error(`"${file.name}": usa PDF, foto (JPG, PNG) o file di testo.`);
}

export class GeminiError extends Error {}

const GEMINI_MESSAGES: [RegExp, string][] = [
  [/API_KEY_INVALID|API key not valid/i, "La chiave Gemini non è valida. Controllala in Impostazioni."],
  [/PERMISSION_DENIED|403/i, "Gemini ha rifiutato la richiesta: controlla la chiave in Impostazioni."],
  [/RESOURCE_EXHAUSTED|429|quota/i, "Hai finito le richieste gratuite di Gemini per ora. Riprova più tardi."],
  [/not found|404/i, "Il modello Gemini indicato non esiste. Lascia vuoto il campo modello in Impostazioni."],
  [/too large|payload|413/i, "Le fonti sono troppo grandi. Usa meno file o file più piccoli."],
];

async function callGemini(key: string, model: string, body: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
    });
  } catch {
    throw new GeminiError("Non riesco a raggiungere Gemini: controlla la connessione.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = `${data?.error?.status ?? ""} ${data?.error?.message ?? ""} ${res.status}`;
    throw new GeminiError(GEMINI_MESSAGES.find(([re]) => re.test(msg))?.[1] ?? "Gemini non ha risposto correttamente. Riprova.");
  }
  return data;
}

/** Crea il piano con Gemini partendo dalle fonti. */
export async function geminiPlan(r: PlanRequest, sources: SourceFile[], textSource = ""): Promise<SourcePlan> {
  const key = gemini.key();
  if (!key) throw new GeminiError("Aggiungi la chiave Gemini in Impostazioni → Piano con l'AI.");
  if (!sources.length && !textSource.trim()) throw new GeminiError("Aggiungi almeno una fonte: un file o del testo.");
  const total = sources.reduce((s, f) => s + f.size, 0);
  if (total > MAX_SOURCES_BYTES) throw new GeminiError("Le fonti superano 15 MB: togli qualche file.");

  const parts: unknown[] = [];
  for (const f of sources) {
    parts.push({ text: `Fonte: ${f.name}` });
    parts.push(f.data ? { inline_data: { mime_type: f.mimeType, data: f.data } } : { text: f.text ?? "" });
  }
  if (textSource.trim()) parts.push({ text: `Fonte: appunti scritti\n${textSource.trim().slice(0, 200_000)}` });
  parts.push({ text: buildPrompt(r) });

  const data = await callGemini(key, gemini.model(), {
    contents: [{ role: "user", parts }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
  });
  const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? "").join("");
  if (!text) {
    const reason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason;
    throw new GeminiError(reason === "SAFETY" || reason ? "Gemini non ha voluto rispondere con queste fonti. Prova con altre." : "Gemini ha risposto vuoto. Riprova.");
  }
  return parsePlanText(text, r);
}

/** Controlla che la chiave funzioni con una richiesta minuscola. */
export async function testGeminiKey(key: string, model = gemini.model()): Promise<void> {
  await callGemini(key.trim(), model, { contents: [{ role: "user", parts: [{ text: "Rispondi solo: ok" }] }], generationConfig: { maxOutputTokens: 5 } });
}
