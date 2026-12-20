import { AlertTriangle, Bot, CalendarRange, Copy, ExternalLink, FileText, KeyRound, ListPlus, Paperclip, Play, Sparkles, Wand2, X } from "lucide-react";
import { useRef, useState } from "react";
import { buildPrompt, gemini, geminiPlan, MAX_SOURCES_BYTES, openExternal, parsePlanText, readSource, type PlanRequest, type SourceFile, type SourcePlan } from "../lib/aiPlan";
import { errorText, newTask } from "../lib/api";
import type { SmartPlan } from "../lib/cloud";
import { smartPlan, studyPlan } from "../lib/premium";
import { addDays, formatMinutes, isoDate } from "../lib/dates";
import { SUBJECTS, subjectColor } from "../lib/subjects";
import { useApp } from "../store";
import { PremiumGate } from "../components/premium";
import { Button, Card, cx, Empty, Input, Label, PageHeader, Segmented, Select, Textarea } from "../components/ui";

const DAY_SHORT = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];

function WeekPlanner() {
  const { tasks, settings, updateSettings, startFocus, toast } = useApp();
  const [plan, setPlan] = useState<SmartPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const open = tasks.filter((t) => t.status !== "done");

  async function generate() {
    setBusy(true);
    try {
      setPlan(smartPlan({ tasks: open, minutesPerDay: settings.minutesPerDay, days: 7, maxBlock: 50 }) as SmartPlan);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="font-semibold">Quanto tempo hai ogni giorno?</div>
            <div className="text-sm text-muted">Minuti di studio disponibili. Il piano non li supera mai.</div>
          </div>
          <Button variant="primary" icon={<Wand2 size={16} />} onClick={generate} disabled={busy || open.length === 0}>
            {busy ? "Calcolo…" : "Pianifica la settimana"}
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-2">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <label key={d} className="rounded-xl border border-line bg-surface-2/50 p-2 text-center">
              <div className="text-xs font-medium text-muted">{DAY_SHORT[d]}</div>
              <input
                type="number"
                min={0}
                max={600}
                step={15}
                value={settings.minutesPerDay[d]}
                onChange={(e) => {
                  const next = settings.minutesPerDay.slice();
                  next[d] = Math.max(0, Math.min(600, Number(e.target.value) || 0));
                  updateSettings({ minutesPerDay: next });
                }}
                className="w-full bg-transparent text-center text-lg font-semibold outline-none tabular"
              />
              <div className="text-[10px] text-muted">min</div>
            </label>
          ))}
        </div>
      </Card>

      {!plan ? (
        <Card>
          <Empty icon={<CalendarRange size={20} />} title="Il tuo piano apparirà qui" text={open.length ? `Distribuirò le tue ${open.length} attività aperte nei prossimi 7 giorni, rispettando scadenze e priorità.` : "Aggiungi qualche attività per poterla pianificare."} />
        </Card>
      ) : (
        <>
          {plan.warnings.map((w) => (
            <div key={w} className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-fg-2">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" /> {w}
            </div>
          ))}
          <div className="stagger grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {plan.days.map((d, i) => (
              <Card key={d.date} className={cx("p-4", i === 0 && "ring-2 ring-accent/40")}>
                <div className="mb-2 flex items-baseline justify-between">
                  <span className="font-semibold capitalize">{i === 0 ? "Oggi" : i === 1 ? "Domani" : d.weekday}</span>
                  <span className="text-xs text-muted tabular">{d.used}/{d.capacity} min</span>
                </div>
                <div className="mb-3 h-1 overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-accent transition-all duration-700" style={{ width: `${d.capacity ? (d.used / d.capacity) * 100 : 0}%` }} />
                </div>
                {d.items.length === 0 && <div className="text-sm text-muted">Giorno libero 🌿</div>}
                <div className="space-y-1.5">
                  {d.items.map((it, j) => (
                    <div key={j} className="group flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-surface-2/70">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: subjectColor(it.subject) === "var(--muted)" ? "var(--accent)" : subjectColor(it.subject) }} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium">{it.title}</div>
                        {it.stepTitle && <div className="truncate text-xs text-muted">{it.stepTitle}</div>}
                      </div>
                      <span className="shrink-0 text-xs text-muted tabular">{it.minutes}′</span>
                      {i === 0 && it.taskId && (
                        <button aria-label="Inizia" className="md:opacity-0 md:group-hover:opacity-100" onClick={() => startFocus(it.taskId, null, Math.min(settings.focusMin, it.minutes))}>
                          <Play size={13} className="text-accent" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
          {plan.unscheduled.length > 0 && (
            <Card className="p-5">
              <div className="mb-2 font-semibold">Non ci sta in questa settimana</div>
              {plan.unscheduled.map((u, i) => (
                <div key={i} className="flex justify-between py-1 text-sm">
                  <span>{u.title}</span>
                  <span className="text-muted tabular">{formatMinutes(u.minutes)}</span>
                </div>
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  );
}

type Method = "focus" | "gemini" | "notebooklm";

const KIND_STYLE: Record<string, string> = {
  studio: "bg-accent-soft text-accent",
  simulazione: "bg-danger/10 text-danger",
  ripasso: "bg-ok/10 text-ok",
};

function StudyCoach() {
  const { saveTask, toast, go } = useApp();
  const [method, setMethod] = useState<Method>(gemini.enabled() ? "gemini" : "focus");
  const [subject, setSubject] = useState("Storia");
  const [topics, setTopics] = useState("");
  const [notes, setNotes] = useState("");
  const [examDate, setExamDate] = useState(isoDate(addDays(new Date(), 7)));
  const [minutes, setMinutes] = useState(60);
  const [plan, setPlan] = useState<SourcePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  // Gemini
  const [files, setFiles] = useState<SourceFile[]>([]);
  const [sourceText, setSourceText] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  // NotebookLM
  const [answer, setAnswer] = useState("");

  const request = (): PlanRequest => ({ subject, examDate, minutesPerDay: minutes, notes });
  const hasKey = gemini.enabled();

  function offlinePlan() {
    const p = studyPlan({ subject, topics: topics.trim() ? topics : notes, examDate, minutesPerDay: minutes });
    setPlan(p as SourcePlan);
  }

  async function generate() {
    setBusy(true);
    setAiError(null);
    try {
      if (method === "focus") offlinePlan();
      else if (method === "gemini") setPlan(await geminiPlan(request(), files, sourceText));
      else setPlan(parsePlanText(answer, request()));
    } catch (e) {
      if (method === "focus") toast(errorText(e), "error");
      else setAiError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      try {
        next.push(await readSource(f));
      } catch (e) {
        toast(errorText(e), "error");
      }
    }
    if (next.reduce((s, f) => s + f.size, 0) > MAX_SOURCES_BYTES) return toast("Le fonti superano 15 MB: scegli file più piccoli.", "error");
    setFiles(next);
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(buildPrompt(request()));
      toast("Richiesta copiata: incollala in NotebookLM.");
    } catch (e) {
      toast(errorText(e), "error");
    }
  }

  async function addAll() {
    if (!plan) return;
    let n = 0;
    for (const d of plan.days) {
      for (const a of d.activities) {
        if (a.kind === "riposo") continue;
        const ok = await saveTask(
          newTask({
            title: a.title,
            notes: a.source ? `Fonte: ${a.source}` : "",
            subject,
            dueDate: d.date,
            estimateMin: Math.max(5, a.minutes),
            priority: a.kind === "simulazione" ? 1 : 2,
            energy: a.kind === "ripasso" ? "bassa" : "media",
            project: `Verifica di ${subject}`,
          }),
        );
        if (ok) n++;
      }
    }
    toast(`${n} attività aggiunte al progetto “Verifica di ${subject}”`);
  }

  const canGenerate =
    method === "focus" ? Boolean(topics.trim()) : method === "gemini" ? hasKey && (files.length > 0 || Boolean(sourceText.trim())) : Boolean(answer.trim());

  return (
    <div className="grid grid-cols-12 gap-5">
      <Card className="col-span-12 space-y-4 p-6 xl:col-span-4">
        <div>
          <Label>Come creare il piano</Label>
          <Segmented
            className="w-full [&>button]:flex-1"
            value={method}
            onChange={(m) => {
              setMethod(m);
              setAiError(null);
            }}
            options={[
              { value: "focus", label: "Focus" },
              { value: "gemini", label: "Gemini" },
              { value: "notebooklm", label: "NotebookLM" },
            ]}
          />
          <p className="mt-2 text-xs text-muted">
            {method === "focus"
              ? "Funziona sempre, anche offline: scrivi tu gli argomenti."
              : method === "gemini"
                ? "Carica le tue fonti: Gemini trova gli argomenti precisi e prepara il piano."
                : "Usa le fonti che hai già in NotebookLM, con un copia e incolla."}
          </p>
        </div>
        <div>
          <Label>Materia</Label>
          <Select value={subject} onChange={(e) => setSubject(e.target.value)}>
            {SUBJECTS.map((s) => (
              <option key={s.name}>{s.name}</option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Data verifica</Label>
            <Input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
          </div>
          <div>
            <Label>Minuti al giorno</Label>
            <Input type="number" min={15} max={300} step={15} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 60)} />
          </div>
        </div>

        {method === "focus" && (
          <div>
            <Label hint="uno per riga">Argomenti</Label>
            <Textarea rows={6} value={topics} onChange={(e) => setTopics(e.target.value)} placeholder={"Rivoluzione francese\nNapoleone\nCongresso di Vienna"} />
          </div>
        )}

        {method !== "focus" && (
          <div>
            <Label hint="facoltativo">Cosa chiede il prof</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="es. capitoli 5-7, soprattutto le date e le cause" />
          </div>
        )}

        {method === "gemini" &&
          (!hasKey ? (
            <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-sm">
              <div className="mb-2 text-fg-2">Per usare Gemini serve la tua chiave API gratuita.</div>
              <Button variant="soft" icon={<KeyRound size={15} />} onClick={() => go("settings")}>
                Aggiungi la chiave
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Label hint="PDF, foto o testo · max 15 MB">Fonti</Label>
              <input ref={fileInput} type="file" multiple hidden accept=".pdf,.txt,.md,image/*,application/pdf,text/plain" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
              <Button variant="secondary" className="w-full" icon={<Paperclip size={15} />} onClick={() => fileInput.current?.click()}>
                Aggiungi file
              </Button>
              {files.map((f, i) => (
                <div key={i} className="flex items-center gap-2 rounded-lg bg-surface-2/70 px-2.5 py-1.5 text-sm">
                  <FileText size={14} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="text-xs text-muted tabular">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                  <button aria-label={`Togli ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                    <X size={14} className="text-muted hover:text-fg" />
                  </button>
                </div>
              ))}
              <Textarea rows={3} value={sourceText} onChange={(e) => setSourceText(e.target.value)} placeholder="…oppure incolla qui appunti o testo del libro" />
            </div>
          ))}

        {method === "notebooklm" && (
          <ol className="space-y-3 text-sm">
            <li>
              <div className="mb-1.5 text-fg-2">1. Copia la richiesta preparata da Focus</div>
              <div className="flex flex-wrap gap-2">
                <Button variant="soft" icon={<Copy size={15} />} onClick={copyPrompt}>
                  Copia richiesta
                </Button>
                <Button variant="ghost" icon={<ExternalLink size={15} />} onClick={() => void openExternal("https://notebooklm.google.com")}>
                  Apri NotebookLM
                </Button>
              </div>
            </li>
            <li className="text-fg-2">2. Nel tuo quaderno con le fonti, incollala nella chat e invia.</li>
            <li>
              <div className="mb-1.5 text-fg-2">3. Copia tutta la risposta e incollala qui</div>
              <Textarea rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder='{"subject": … }' />
            </li>
          </ol>
        )}

        <Button
          variant="primary"
          className="w-full"
          icon={method === "focus" ? <Bot size={16} /> : <Sparkles size={16} />}
          onClick={generate}
          disabled={busy || !canGenerate}
        >
          {busy ? (method === "gemini" ? "Gemini sta leggendo le fonti…" : "Preparo il piano…") : method === "notebooklm" ? "Leggi il piano" : "Crea il piano di studio"}
        </Button>

        {aiError && (
          <div className="space-y-2 rounded-xl border border-warn/30 bg-warn/10 p-3 text-sm text-fg-2">
            <div className="flex items-start gap-2">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" /> {aiError}
            </div>
            <Button variant="ghost" onClick={() => { setMethod("focus"); setAiError(null); }}>
              Usa il piano di Focus
            </Button>
          </div>
        )}
      </Card>
      <div className="col-span-12 xl:col-span-8">
        {!plan ? (
          <Card className="h-full">
            <Empty
              icon={method === "focus" ? <Bot size={20} /> : <Sparkles size={20} />}
              title="Il tuo coach per le verifiche"
              text={
                method === "focus"
                  ? "Studio degli argomenti, ripassi dilazionati a 1, 3 e 7 giorni, esercizi e una simulazione finale il giorno prima."
                  : "L'AI legge le tue fonti, le divide in argomenti precisi (con pagine e capitoli) e li distribuisce nei giorni, con ripassi e simulazione finale."
              }
            />
          </Card>
        ) : (
          <Card className="anim-scale-in p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold">Piano per la verifica di {plan.subject}</div>
                <div className="text-sm text-muted">{plan.days.length} giorni · {formatMinutes(plan.totalMinutes)} in totale</div>
              </div>
              <Button variant="soft" icon={<ListPlus size={16} />} onClick={addAll}>
                Aggiungi alle attività
              </Button>
            </div>
            {plan.topics && plan.topics.length > 0 && (
              <div className="mb-4 flex flex-wrap gap-1.5">
                {plan.topics.map((t) => (
                  <span key={t} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-fg-2">{t}</span>
                ))}
              </div>
            )}
            <div className="max-h-[520px] space-y-3 overflow-auto pr-1">
              {plan.days.map((d) => (
                <div key={d.date} className="rounded-xl border border-line p-3">
                  <div className="mb-1.5 text-sm font-semibold capitalize">
                    {d.weekday} <span className="font-normal text-muted">{parseLocal(d.date).toLocaleDateString("it-IT", { day: "numeric", month: "short" })}</span>
                  </div>
                  {d.activities.length === 0 && <div className="text-sm text-muted">Riposo</div>}
                  {d.activities.map((a, i) => (
                    <div key={i} className="flex items-start gap-2 py-0.5 text-sm">
                      <span className={cx("mt-0.5 w-24 shrink-0 rounded-md px-1.5 py-0.5 text-center text-[11px] font-medium capitalize", KIND_STYLE[a.kind] ?? "bg-surface-3 text-muted")}>{a.kind}</span>
                      <span className="min-w-0 flex-1">
                        {a.title}
                        {a.source && <span className="block text-xs text-muted">{a.source}</span>}
                      </span>
                      <span className="text-xs text-muted tabular">{a.minutes}′</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

const parseLocal = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function Planner() {
  const [tab, setTab] = useState<"week" | "coach">("week");
  return (
    <div className="anim-fade-up">
      <PageHeader
        title="Pianificatore"
        subtitle="La tua settimana organizzata, e un piano per ogni verifica."
        actions={
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "week", label: "Settimana" },
              { value: "coach", label: "Coach verifiche" },
            ]}
          />
        }
      />
      <PremiumGate title="Pianificazione intelligente" text="Con Premium Focus organizza la tua settimana e prepara un piano di studio per ogni verifica.">
        {tab === "week" ? <WeekPlanner /> : <StudyCoach />}
      </PremiumGate>
    </div>
  );
}
