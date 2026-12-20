import { ArrowRight, BatteryFull, BatteryLow, BatteryMedium, Check, Compass, ListTree, Play, RefreshCw, Sparkles } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import type { Energy, Step } from "../lib/api";
import { formatMinutes } from "../lib/dates";
import { breakDown, energyFromHour, explain, recommend, type Recommendation } from "../lib/engine";
import { useApp } from "../store";
import { Button, Card, cx, Empty, PageHeader, PriorityBadge, SubjectTag } from "../components/ui";

const TIMES = [15, 30, 45, 60, 90, 120];
const ENERGIES: { value: Energy; label: string; text: string; icon: ReactNode }[] = [
  { value: "bassa", label: "Bassa", text: "Sono stanco, mi serve qualcosa di facile", icon: <BatteryLow size={20} /> },
  { value: "media", label: "Media", text: "Posso concentrarmi, senza esagerare", icon: <BatteryMedium size={20} /> },
  { value: "alta", label: "Alta", text: "Sono carico, posso affrontare cose difficili", icon: <BatteryFull size={20} /> },
];

export function Assistant() {
  const { tasks, settings, saveTask, startFocus, go, toast } = useApp();
  const [minutes, setMinutes] = useState(settings.defaultMinutes);
  const [energy, setEnergy] = useState<Energy>(energyFromHour());
  const [asked, setAsked] = useState(false);
  const [skip, setSkip] = useState(0);

  const recs = useMemo(() => recommend(tasks, minutes, energy), [tasks, minutes, energy]);
  const rec: Recommendation | undefined = recs[skip % Math.max(1, recs.length)];
  const steps: Step[] = rec ? rec.generatedSteps ?? rec.task.steps : [];

  async function start() {
    if (!rec) return;
    let task = rec.task;
    if (rec.generatedSteps) {
      const saved = await saveTask({ ...task, steps: rec.generatedSteps });
      if (saved) task = saved;
    }
    startFocus(task.id, rec.step.id, Math.min(settings.focusMin, rec.sessionMinutes));
  }

  async function saveSteps() {
    if (!rec) return;
    const s = rec.task.steps.length ? breakDown(rec.task) : rec.generatedSteps ?? breakDown(rec.task);
    const saved = await saveTask({ ...rec.task, steps: s });
    if (saved) toast("Passi salvati nell'attività");
  }

  const open = tasks.filter((t) => t.status !== "done");

  return (
    <div className="anim-fade-up">
      <PageHeader title="Da dove inizio?" subtitle="Dimmi quanto tempo ed energia hai: ti propongo una sola cosa da fare adesso." />

      {open.length === 0 ? (
        <Card>
          <Empty
            icon={<Compass size={20} />}
            title="Nessuna attività aperta"
            text="Aggiungi qualche attività o scarica i pensieri nel Brain Dump, poi torna qui."
            action={<Button variant="primary" onClick={() => go("dump")}>Apri il Brain Dump</Button>}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-12 gap-5">
          <Card className="col-span-12 p-6 xl:col-span-5">
            <div className="text-[13px] font-semibold tracking-wide text-muted uppercase">1 · Tempo disponibile</div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {TIMES.map((t) => (
                <button
                  key={t}
                  onClick={() => { setMinutes(t); setSkip(0); }}
                  className={cx(
                    "h-12 rounded-xl border text-sm font-semibold transition-all tabular",
                    minutes === t ? "border-accent bg-accent-soft text-accent" : "border-line hover:border-accent/40 hover:bg-surface-2",
                  )}
                >
                  {formatMinutes(t)}
                </button>
              ))}
            </div>

            <div className="mt-7 text-[13px] font-semibold tracking-wide text-muted uppercase">2 · Energia adesso</div>
            <div className="mt-3 space-y-2">
              {ENERGIES.map((e) => (
                <button
                  key={e.value}
                  onClick={() => { setEnergy(e.value); setSkip(0); }}
                  className={cx(
                    "flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all",
                    energy === e.value ? "border-accent bg-accent-soft" : "border-line hover:border-accent/40 hover:bg-surface-2",
                  )}
                >
                  <span className={energy === e.value ? "text-accent" : "text-muted"}>{e.icon}</span>
                  <span>
                    <span className={cx("block text-sm font-semibold", energy === e.value && "text-accent")}>{e.label}</span>
                    <span className="block text-xs text-muted">{e.text}</span>
                  </span>
                </button>
              ))}
            </div>
            <Button variant="primary" size="lg" className="mt-6 w-full" icon={<Sparkles size={17} />} onClick={() => { setAsked(true); setSkip(0); }}>
              Dimmi da dove iniziare
            </Button>
          </Card>

          <div className="col-span-12 xl:col-span-7">
            {!asked || !rec ? (
              <Card className="flex h-full min-h-[380px] items-center justify-center">
                <Empty icon={<Compass size={20} />} title="Pronto quando lo sei tu" text={`Analizzerò le tue ${open.length} attività aperte considerando scadenze, priorità, durata ed energia.`} />
              </Card>
            ) : (
              <div key={`${rec.task.id}-${minutes}-${energy}`} className="stagger space-y-5">
                <Card className="relative overflow-hidden p-6">
                  <div className="pointer-events-none absolute -top-20 -right-20 size-64 rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--accent)_20%,transparent),transparent_70%)]" />
                  <div className="relative">
                    <div className="text-[13px] font-semibold text-accent">Inizia da qui</div>
                    <div className="mt-2 text-[24px] leading-snug font-semibold tracking-[-0.02em]">{rec.step.title}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                      {rec.step.title !== rec.task.title && <span>Parte di “{rec.task.title}”</span>}
                      <SubjectTag name={rec.task.subject} />
                      <PriorityBadge p={rec.task.priority} />
                    </div>
                    <p className="mt-4 rounded-xl bg-surface-2/70 px-4 py-3 text-sm text-fg-2">{explain(rec)}</p>
                    <div className="mt-5 flex flex-wrap gap-2">
                      <Button variant="primary" size="lg" icon={<Play size={17} />} onClick={start}>
                        Inizia ora · {Math.min(settings.focusMin, rec.sessionMinutes)} min
                      </Button>
                      {recs.length > 1 && (
                        <Button variant="ghost" size="lg" icon={<RefreshCw size={16} />} onClick={() => setSkip((s) => s + 1)}>
                          Non questa
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>

                <Card className="p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 font-semibold">
                      <ListTree size={17} className="text-accent" /> Piccoli passi
                    </div>
                    {rec.generatedSteps && (
                      <Button size="sm" variant="soft" onClick={saveSteps}>
                        Salva i passi nell'attività
                      </Button>
                    )}
                  </div>
                  {steps.length ? (
                    <ol className="space-y-1">
                      {steps.map((s, i) => (
                        <li key={s.id} className={cx("flex items-center gap-3 rounded-xl px-3 py-2", s.id === rec.step.id && "bg-accent-soft")}>
                          <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", s.done ? "bg-ok/15 text-ok" : s.id === rec.step.id ? "bg-accent text-on-accent" : "bg-surface-3 text-muted")}>
                            {s.done ? <Check size={13} /> : i + 1}
                          </span>
                          <span className={cx("flex-1 text-sm", s.done && "text-muted line-through", s.id === rec.step.id && "font-medium")}>{s.title}</span>
                          <span className="text-xs text-muted tabular">{s.minutes} min</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-sm text-muted">Attività già piccola: fai direttamente quella.</p>
                  )}
                </Card>

                {recs.length > 1 && (
                  <Card className="p-5">
                    <div className="mb-2 text-[13px] font-medium text-muted">Alternative</div>
                    {recs
                      .filter((r) => r !== rec)
                      .slice(0, 3)
                      .map((r) => (
                        <button
                          key={r.task.id}
                          onClick={() => setSkip(recs.indexOf(r))}
                          className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-surface-2/70"
                        >
                          <span className="flex-1 truncate">{r.task.title}</span>
                          <span className="text-xs text-muted">{formatMinutes(r.task.estimateMin)}</span>
                          <ArrowRight size={14} className="text-muted" />
                        </button>
                      ))}
                  </Card>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
