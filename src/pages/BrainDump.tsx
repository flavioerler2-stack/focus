import { ArrowRight, BrainCircuit, Check, Lightbulb, ListPlus, Mic, Save, Square, Trash2, Undo2, Wand2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { dictationKind, startDictation } from "../lib/dictation";
import { api, errorText, type Priority } from "../lib/api";
import { relativeTime } from "../lib/dates";
import { parseDump, type Suggestion } from "../lib/parse";
import { SUBJECTS } from "../lib/subjects";
import { useApp } from "../store";
import { Button, Card, cx, Empty, IconButton, PageHeader, Textarea } from "../components/ui";

const KIND_LABEL: Record<Suggestion["kind"], string> = {
  compito: "Compito",
  idea: "Idea",
  impegno: "Impegno",
  pensiero: "Pensiero",
};

export function BrainDump() {
  const { tasks, dumps, refreshDumps, saveTask, toast, go } = useApp();
  const [text, setText] = useState("");
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const [sourceDump, setSourceDump] = useState<number | null>(null);
  const projects = useMemo(() => Array.from(new Set(tasks.map((t) => t.project).filter(Boolean))), [tasks]);

  function analyze(content = text, dumpId: number | null = null) {
    const res = parseDump(content, projects);
    if (!res.length) return toast("Scrivi almeno un pensiero (una riga per idea).", "error");
    setItems(res);
    setSourceDump(dumpId);
  }

  async function saveOnly() {
    if (!text.trim()) return;
    try {
      await api.addDump(text);
      await refreshDumps();
      setText("");
      toast("Pensieri salvati. Puoi trasformarli quando vuoi.");
    } catch (e) {
      toast(errorText(e), "error");
    }
  }

  async function convert() {
    if (!items) return;
    const chosen = items.filter((i) => i.include && i.task.title.trim());
    if (!chosen.length) return toast("Seleziona almeno un elemento.", "error");
    let n = 0;
    for (const s of chosen) if (await saveTask(s.task)) n++;
    try {
      if (sourceDump) await api.setDumpProcessed(sourceDump, true);
      else if (text.trim()) {
        const id = await api.addDump(text);
        await api.setDumpProcessed(id, true);
      }
      await refreshDumps();
    } catch (e) {
      toast(errorText(e), "error");
    }
    toast(`${n} ${n === 1 ? "attività creata" : "attività create"} ✨`);
    setItems(null);
    setText("");
    setSourceDump(null);
  }

  const update = (key: string, patch: Partial<Suggestion["task"]>) =>
    setItems((l) => l && l.map((i) => (i.key === key ? { ...i, task: { ...i.task, ...patch } } : i)));

  const lines = text.split("\n").filter((l) => l.trim()).length;

  // ----- Dettatura vocale (solo telefono) -----
  const canDictate = dictationKind() !== null;
  const [mic, setMic] = useState(false);
  const [partial, setPartial] = useState("");
  const stopRef = useRef<(() => void) | null>(null);

  async function toggleMic() {
    if (mic) {
      stopRef.current?.();
      return;
    }
    setMic(true);
    setPartial("");
    stopRef.current = await startDictation({
      onPartial: setPartial,
      // Ogni frase detta diventa una riga (cioè un pensiero) del Brain Dump.
      onFinal: (t) => {
        const line = t.charAt(0).toUpperCase() + t.slice(1);
        setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, "")}\n${line}` : line));
        setPartial("");
      },
      onError: (m) => toast(m, "error"),
      onEnd: () => {
        setMic(false);
        setPartial("");
        stopRef.current = null;
      },
    });
  }
  useEffect(() => () => stopRef.current?.(), []);

  return (
    <div className="anim-fade-up">
      <PageHeader title="Brain Dump" subtitle="Svuota la testa. Scrivi tutto, senza ordine: ci pensa Focus a fare chiarezza." />

      {!items ? (
        <div className="grid grid-cols-12 gap-5">
          <Card className="col-span-12 p-2 xl:col-span-8">
            <Textarea
              autoFocus
              rows={14}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.ctrlKey) analyze();
              }}
              placeholder={
                "Una riga per pensiero, per esempio:\n\n- studiare storia cap. 5 per la verifica di venerdì\n- esercizi di matematica pag. 120 per domani\n- chiamare Marco per il progetto #ricerca-scienze\n- comprare quaderno\n- idea: fare flashcard di inglese\n- magari sistemare la scrivania"
              }
              className="border-0 bg-transparent text-[15px] focus:ring-0"
            />
            {mic && (
              <div className="mx-3 mb-3 flex items-start gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-sm text-accent">
                <span className="relative mt-1 flex size-2.5 shrink-0">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
                </span>
                <span className="min-w-0">{partial || "Ti ascolto… parla pure, una cosa alla volta."}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 pt-3 pb-1">
              <span className="hidden text-xs text-muted md:inline">
                {lines} {lines === 1 ? "riga" : "righe"} · Ctrl+Invio per analizzare · usa #progetto per i progetti
              </span>
              <div className="flex w-full flex-wrap justify-end gap-2 md:w-auto">
                {canDictate && (
                  <Button
                    variant={mic ? "danger" : "soft"}
                    icon={mic ? <Square size={15} /> : <Mic size={16} />}
                    onClick={toggleMic}
                    className="mr-auto md:mr-0"
                  >
                    {mic ? "Stop" : "Detta"}
                  </Button>
                )}
                <Button variant="ghost" icon={<Save size={16} />} onClick={saveOnly} disabled={!text.trim()}>
                  Salva per dopo
                </Button>
                <Button variant="primary" icon={<Wand2 size={16} />} onClick={() => analyze()} disabled={!text.trim()}>
                  Trasforma in attività
                </Button>
              </div>
            </div>
          </Card>

          <div className="col-span-12 space-y-5 xl:col-span-4">
            <Card className="p-5">
              <div className="mb-3 flex items-center gap-2 font-semibold">
                <Lightbulb size={17} className="text-warn" /> Come funziona
              </div>
              <ul className="space-y-2.5 text-sm text-fg-2">
                <li>✍️ Scrivi tutto quello che hai in testa, anche in disordine.</li>
                <li>🗓️ Parole come <b>domani</b>, <b>venerdì</b> o <b>12/3</b> diventano scadenze.</li>
                <li>📚 Riconosco la materia (es. “versione di latino”).</li>
                <li>🔥 <b>urgente</b>, <b>verifica</b>, <b>!</b> alzano la priorità; <b>magari</b> la abbassa.</li>
                <li>⏱️ “30 min” o “2 ore” impostano la durata.</li>
              </ul>
            </Card>
            <Card className="p-5">
              <div className="mb-2 font-semibold">Pensieri salvati</div>
              {dumps.length === 0 && <p className="text-sm text-muted">Nessun pensiero salvato.</p>}
              <div className="-mx-2 max-h-72 space-y-1 overflow-auto">
                {dumps.map((d) => (
                  <div key={d.id} className="group rounded-xl px-2 py-2 hover:bg-surface-2/70">
                    <div className={cx("line-clamp-2 text-sm whitespace-pre-line", d.processed && "text-muted")}>{d.content}</div>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-xs text-muted">
                        {relativeTime(d.createdAt)} {d.processed && "· trasformato"}
                      </span>
                      <div className="flex transition md:opacity-0 md:group-hover:opacity-100">
                        {!d.processed && (
                          <IconButton label="Trasforma in attività" onClick={() => { setText(d.content); analyze(d.content, d.id); }}>
                            <Wand2 size={14} />
                          </IconButton>
                        )}
                        {d.processed && (
                          <IconButton label="Segna come da elaborare" onClick={async () => { await api.setDumpProcessed(d.id, false); refreshDumps(); }}>
                            <Undo2 size={14} />
                          </IconButton>
                        )}
                        <IconButton label="Elimina" onClick={async () => { await api.deleteDump(d.id); refreshDumps(); }}>
                          <Trash2 size={14} />
                        </IconButton>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      ) : (
        <Card className="anim-scale-in p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-semibold">Ecco cosa ho capito</h2>
              <p className="text-sm text-muted">Controlla e correggi. I pensieri non selezionati non diventano attività.</p>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setItems(null)}>
                Indietro
              </Button>
              <Button variant="primary" icon={<ListPlus size={16} />} onClick={convert}>
                Crea {items.filter((i) => i.include).length} attività
              </Button>
            </div>
          </div>
          {items.length === 0 ? (
            <Empty icon={<BrainCircuit size={20} />} title="Niente da trasformare" text="Prova a scrivere un pensiero per riga." />
          ) : (
            <div className="stagger space-y-2">
              {items.map((s) => (
                <div key={s.key} className={cx("rounded-xl border p-3 transition", s.include ? "border-line bg-surface" : "border-dashed border-line opacity-55")}>
                  <div className="flex items-center gap-3">
                    <button
                      aria-label="Includi"
                      onClick={() => setItems((l) => l && l.map((i) => (i.key === s.key ? { ...i, include: !i.include } : i)))}
                      className={cx("flex size-5 shrink-0 items-center justify-center rounded-md border-[1.5px] transition", s.include ? "border-accent bg-accent text-on-accent" : "border-muted/50")}
                    >
                      {s.include && <Check size={12} strokeWidth={3} />}
                    </button>
                    <span className="w-[72px] shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 text-center text-[11px] font-medium text-muted">{KIND_LABEL[s.kind]}</span>
                    <input
                      className="min-w-0 flex-1 bg-transparent text-[14px] font-medium outline-none"
                      value={s.task.title}
                      onChange={(e) => update(s.key, { title: e.target.value })}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 pl-8 text-xs">
                    <select className="rounded-lg border border-line bg-surface-2/60 px-2 py-1" value={s.task.subject} onChange={(e) => update(s.key, { subject: e.target.value })}>
                      <option value="">Materia: nessuna</option>
                      {SUBJECTS.map((x) => (
                        <option key={x.name}>{x.name}</option>
                      ))}
                    </select>
                    <input
                      className="w-36 rounded-lg border border-line bg-surface-2/60 px-2 py-1 outline-none"
                      placeholder="Progetto"
                      value={s.task.project}
                      onChange={(e) => update(s.key, { project: e.target.value })}
                    />
                    <select className="rounded-lg border border-line bg-surface-2/60 px-2 py-1" value={s.task.priority} onChange={(e) => update(s.key, { priority: Number(e.target.value) as Priority })}>
                      <option value={1}>Priorità alta</option>
                      <option value={2}>Priorità media</option>
                      <option value={3}>Priorità bassa</option>
                    </select>
                    <input
                      type="date"
                      className="rounded-lg border border-line bg-surface-2/60 px-2 py-1"
                      value={s.task.dueDate ?? ""}
                      onChange={(e) => update(s.key, { dueDate: e.target.value || null })}
                    />
                    <span className="flex items-center gap-1 rounded-lg border border-line bg-surface-2/60 px-2 py-1">
                      <input
                        type="number"
                        min={5}
                        max={600}
                        step={5}
                        className="w-12 bg-transparent outline-none"
                        value={s.task.estimateMin}
                        onChange={(e) => update(s.key, { estimateMin: Number(e.target.value) || 5 })}
                      />
                      min
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 flex justify-end">
            <button onClick={() => go("assistant")} className="inline-flex items-center gap-1 text-sm text-muted hover:text-accent">
              Poi chiedi all'assistente da dove iniziare <ArrowRight size={14} />
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
