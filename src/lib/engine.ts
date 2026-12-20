/**
 * Assistente decisionale: logica locale ed euristica.
 * Dato tempo ed energia disponibili, assegna un punteggio a ogni attività,
 * sceglie UNA azione concreta e, se serve, scompone l'attività in passi piccoli.
 */
import type { Energy, Step, Task } from "./api";
import { uid } from "./api";
import { daysUntil } from "./dates";

export interface Recommendation {
  task: Task;
  score: number;
  reasons: string[];
  /** Il passo concreto da cui partire (un passo esistente o generato). */
  step: Step;
  /** Passi suggeriti se l'attività non ne aveva. */
  generatedSteps: Step[] | null;
  /** Minuti consigliati per la sessione. */
  sessionMinutes: number;
}

const ENERGY_LEVEL: Record<Energy, number> = { bassa: 1, media: 2, alta: 3 };

function remainingMinutes(t: Task): number {
  const open = t.steps.filter((s) => !s.done);
  if (t.steps.length && open.length) return open.reduce((a, s) => a + (s.minutes || 10), 0);
  return t.estimateMin;
}

export function scoreTask(t: Task, minutes: number, energy: Energy): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];
  const days = daysUntil(t.dueDate);

  if (days !== null) {
    if (days < 0) { score += 60; reasons.push("è già scaduta"); }
    else if (days === 0) { score += 50; reasons.push("scade oggi"); }
    else if (days === 1) { score += 38; reasons.push("scade domani"); }
    else if (days <= 3) { score += 26; reasons.push(`scade tra ${days} giorni`); }
    else if (days <= 7) { score += 12; reasons.push("scade questa settimana"); }
    else score += 4;
  }

  if (t.priority === 1) { score += 28; reasons.push("ha priorità alta"); }
  else if (t.priority === 2) score += 14;
  else score += 3;

  const need = remainingMinutes(t);
  if (need <= minutes) {
    score += 18;
    reasons.push(need <= minutes / 2 ? "la finisci con tempo che avanza" : "ci sta nel tempo che hai");
  } else if (t.steps.some((s) => !s.done) || need <= minutes * 3) {
    score += 4; // si può avanzare a pezzi
  } else {
    score -= 10;
  }

  const diff = ENERGY_LEVEL[t.energy] - ENERGY_LEVEL[energy];
  if (diff === 0) { score += 14; reasons.push("è adatta alla tua energia di adesso"); }
  else if (diff < 0) score += energy === "alta" ? 4 : 9; // più leggera del previsto: va bene
  else score -= 14 * diff; // troppo pesante per ora

  // Già iniziata: il cervello ama chiudere i cerchi.
  const done = t.steps.filter((s) => s.done).length;
  if (done > 0 && done < t.steps.length) { score += 10; reasons.push("l'hai già iniziata"); }

  // Energia bassa: premia le cose brevi.
  if (energy === "bassa" && need <= 20) { score += 10; reasons.push("è breve, ottima per ripartire"); }

  return { score, reasons };
}

// ---------- Scomposizione in passi ----------

type Template = { test: RegExp; steps: [string, number][] };

const TEMPLATES: Template[] = [
  {
    test: /verifica|interrogazion|esame|test\b/i,
    steps: [
      ["Elenca gli argomenti che porta la verifica", 5],
      ["Segna con un colore quelli che sai meno", 5],
      ["Ripassa il primo argomento debole con uno schema", 25],
      ["Fai 3 esercizi o domande su quell'argomento", 20],
      ["Ripeti a voce senza guardare gli appunti", 10],
      ["Ripassa gli altri argomenti, uno per sessione", 25],
      ["Simula la verifica a tempo", 30],
    ],
  },
  {
    test: /\btema\b|saggio|relazione|essay|articolo|testo argomentativo/i,
    steps: [
      ["Rileggi la traccia e sottolinea le parole chiave", 5],
      ["Brainstorming: scrivi 10 idee senza giudicarle", 10],
      ["Prepara la scaletta (introduzione, 3 punti, conclusione)", 10],
      ["Scrivi l'introduzione", 15],
      ["Scrivi il corpo, un punto alla volta", 30],
      ["Scrivi la conclusione", 10],
      ["Rileggi e correggi errori e ripetizioni", 10],
    ],
  },
  {
    test: /esercizi|problemi|equazion|calcol/i,
    steps: [
      ["Rileggi la teoria e un esempio svolto", 10],
      ["Fai il primo esercizio con calma", 10],
      ["Fai gli esercizi successivi", 25],
      ["Controlla i risultati e segna gli errori", 10],
      ["Rifai l'esercizio sbagliato", 10],
    ],
  },
  {
    test: /studiare|studio|ripass|imparare|capitolo|pagine|lezione/i,
    steps: [
      ["Prepara il materiale e libera la scrivania", 5],
      ["Sfoglia il capitolo: leggi titoli e grassetti", 5],
      ["Leggi la prima parte e sottolinea poco", 15],
      ["Fai uno schema o una mappa della prima parte", 10],
      ["Leggi e schematizza la parte successiva", 20],
      ["Ripeti a voce senza guardare", 10],
      ["Scrivi 3 domande che potrebbero farti", 5],
    ],
  },
  {
    test: /versione|traduzion/i,
    steps: [
      ["Leggi tutto il testo e il titolo", 5],
      ["Individua verbi e soggetti della prima frase", 10],
      ["Traduci le prime righe", 20],
      ["Traduci il resto, frase per frase", 30],
      ["Rileggi la traduzione in italiano scorrevole", 10],
    ],
  },
  {
    test: /progetto|ricerca|presentazione|tesina|slide/i,
    steps: [
      ["Scrivi in una frase cosa significa “finito”", 5],
      ["Elenca le parti del lavoro", 10],
      ["Raccogli le fonti o i materiali per la prima parte", 20],
      ["Fai una bozza veloce della prima parte", 25],
      ["Completa le altre parti, una per sessione", 30],
      ["Rivedi tutto e sistema i dettagli", 15],
    ],
  },
  {
    test: /leggere|lettura|libro|romanzo/i,
    steps: [
      ["Trova il punto dove eri arrivato", 2],
      ["Leggi 10 pagine", 20],
      ["Scrivi 3 righe su cosa è successo", 5],
    ],
  },
  {
    test: /sistemare|ordinare|pulire|organizzare/i,
    steps: [
      ["Scegli una sola zona da sistemare", 2],
      ["Butta o metti via 10 oggetti", 10],
      ["Rimetti in ordine quello che resta", 10],
    ],
  },
];

function scaleSteps(raw: [string, number][], total: number): Step[] {
  const sum = raw.reduce((a, [, m]) => a + m, 0);
  const factor = total > 0 ? Math.max(0.6, Math.min(2.5, total / sum)) : 1;
  return raw.map(([title, m]) => ({
    id: uid(),
    title,
    minutes: Math.max(2, Math.round((m * factor) / 5) * 5 || m),
    done: false,
  }));
}

/** Scompone un'attività in passi piccoli e concreti. */
export function breakDown(t: Task): Step[] {
  const text = `${t.title} ${t.notes}`;
  const tpl = TEMPLATES.find((x) => x.test.test(text));
  if (tpl) return scaleSteps(tpl.steps, t.estimateMin);
  if (t.estimateMin <= 15) {
    return [
      { id: uid(), title: `Prepara quello che serve per: ${t.title.toLowerCase()}`, minutes: 2, done: false },
      { id: uid(), title: "Fallo adesso, senza pensarci troppo", minutes: Math.max(5, t.estimateMin - 2), done: false },
    ];
  }
  return scaleSteps(
    [
      ["Scrivi in una frase qual è il risultato finale", 3],
      ["Elenca le 3 cose da fare per arrivarci", 5],
      ["Fai la prima cosa per 10 minuti (anche male)", 10],
      ["Continua con la seconda cosa", 20],
      ["Completa e controlla il risultato", 15],
    ],
    t.estimateMin,
  );
}

export function needsBreakdown(t: Task, minutes: number): boolean {
  return t.steps.length === 0 && (t.estimateMin > 30 || t.estimateMin > minutes);
}

export function recommend(tasks: Task[], minutes: number, energy: Energy): Recommendation[] {
  const open = tasks.filter((t) => t.status !== "done");
  return open
    .map((task) => {
      const { score, reasons } = scoreTask(task, minutes, energy);
      const generated = needsBreakdown(task, minutes) ? breakDown(task) : null;
      const steps = generated ?? task.steps;
      const step =
        steps.find((s) => !s.done) ??
        ({ id: uid(), title: task.title, minutes: task.estimateMin, done: false } as Step);
      // Sessione: copre i primi passi che entrano nel tempo, con un minimo di 10 minuti.
      let acc = 0;
      for (const s of steps.filter((x) => !x.done)) {
        if (acc + s.minutes > minutes) break;
        acc += s.minutes;
      }
      const sessionMinutes = Math.max(10, Math.min(minutes, acc || Math.min(task.estimateMin, minutes)));
      return { task, score, reasons, step, generatedSteps: generated, sessionMinutes };
    })
    .sort((a, b) => b.score - a.score);
}

export function energyFromHour(): Energy {
  const h = new Date().getHours();
  if (h >= 9 && h < 12) return "alta";
  if (h >= 22 || h < 7 || (h >= 14 && h < 15)) return "bassa";
  return "media";
}

export function explain(rec: Recommendation): string {
  const r = rec.reasons.slice(0, 3);
  if (!r.length) return "È la scelta più equilibrata tra urgenza, tempo ed energia.";
  const text = r.length === 1 ? r[0] : `${r.slice(0, -1).join(", ")} e ${r[r.length - 1]}`;
  return `Perché ${text}.`;
}
