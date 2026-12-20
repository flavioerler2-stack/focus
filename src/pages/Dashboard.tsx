import { ArrowRight, BrainCircuit, CalendarCheck, CheckCircle2, Compass, Flame, Play, Plus, Sparkles, Timer } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { newTask, type Task } from "../lib/api";
import { formatMinutes, greeting, longDate, relativeTime } from "../lib/dates";
import { energyFromHour, explain, recommend } from "../lib/engine";
import { doneOn, focusMinutes, pomodoros, sessionsOn, streak, todayTasks } from "../lib/stats";
import { useApp } from "../store";
import { TaskEditor } from "../components/TaskEditor";
import { TaskRow } from "../components/TaskRow";
import { Button, Card, Empty, Ring, SubjectTag } from "../components/ui";
import { WeekChart } from "../components/WeekChart";

export function Dashboard() {
  const { user, tasks, sessions, settings, go, startFocus, saveTask } = useApp();
  const [editing, setEditing] = useState<Task | null>(null);

  const today = useMemo(() => todayTasks(tasks).slice(0, 7), [tasks]);
  const todaySessions = sessionsOn(sessions, new Date());
  const pomos = pomodoros(todaySessions);
  const minutes = focusMinutes(todaySessions);
  const doneToday = doneOn(tasks, new Date()).length;
  const openCount = tasks.filter((t) => t.status !== "done").length;
  const st = streak(sessions);
  const rec = useMemo(() => recommend(tasks, settings.defaultMinutes, energyFromHour())[0], [tasks, settings.defaultMinutes]);
  const first = user.displayName.split(" ")[0];

  async function startRec() {
    if (!rec) return;
    let task = rec.task;
    if (rec.generatedSteps) {
      const saved = await saveTask({ ...task, steps: rec.generatedSteps });
      if (saved) task = saved;
    }
    startFocus(task.id, rec.step.id, Math.min(settings.focusMin, rec.sessionMinutes));
  }

  return (
    <div className="stagger">
      <div className="mb-8">
        <div className="text-sm font-medium text-muted capitalize">{longDate()}</div>
        <h1 className="mt-1 text-[34px] font-semibold tracking-[-0.03em]">
          {greeting()}, {first}.
        </h1>
      </div>

      <div className="grid grid-cols-12 gap-5">
        {/* Prossima azione */}
        <Card className="relative col-span-12 overflow-hidden p-6 xl:col-span-8">
          <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--accent)_18%,transparent),transparent_70%)]" />
          <div className="relative">
            <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-accent">
              <Sparkles size={15} /> Prossima azione suggerita
            </div>
            {rec ? (
              <>
                <div className="text-[22px] leading-snug font-semibold tracking-[-0.02em]">{rec.step.title}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                  {rec.step.title !== rec.task.title && <span>per “{rec.task.title}”</span>}
                  <SubjectTag name={rec.task.subject} />
                </div>
                <p className="mt-3 text-sm text-fg-2">{explain(rec)}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button variant="primary" icon={<Play size={16} />} onClick={startRec}>
                    Inizia · {Math.min(settings.focusMin, rec.sessionMinutes)} min
                  </Button>
                  <Button variant="ghost" icon={<Compass size={16} />} onClick={() => go("assistant")}>
                    Scegli in base a tempo ed energia
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="text-[22px] font-semibold tracking-[-0.02em]">Mente libera. Niente in sospeso.</div>
                <p className="mt-2 text-sm text-muted">Scarica i pensieri nel Brain Dump: li trasformiamo in attività.</p>
                <div className="mt-5">
                  <Button variant="primary" icon={<BrainCircuit size={16} />} onClick={() => go("dump")}>
                    Apri il Brain Dump
                  </Button>
                </div>
              </>
            )}
          </div>
        </Card>

        {/* Progressi */}
        <Card className="col-span-12 flex items-center gap-6 p-6 sm:col-span-6 xl:col-span-4">
          <Ring value={pomos / Math.max(1, settings.dailyGoal)} size={112} stroke={10}>
            <div className="text-[26px] font-semibold tabular">{pomos}</div>
            <div className="-mt-0.5 text-xs text-muted">di {settings.dailyGoal}</div>
          </Ring>
          <div>
            <div className="text-[13px] font-medium text-muted">Pomodori di oggi</div>
            <div className="mt-1 text-xl font-semibold tabular">{formatMinutes(minutes)}</div>
            <div className="text-sm text-muted">di concentrazione</div>
            <button onClick={() => go("focus")} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:gap-2 transition-all">
              Vai al Focus <ArrowRight size={14} />
            </button>
          </div>
        </Card>

        <Stat icon={<CheckCircle2 size={18} />} label="Completate oggi" value={doneToday} tone="#16a34a" />
        <Stat icon={<CalendarCheck size={18} />} label="Attività aperte" value={openCount} tone="#5b4ff0" />
        <Stat icon={<Flame size={18} />} label="Giorni di fila" value={st} tone="#f97316" />
        <Stat icon={<Timer size={18} />} label="Sessioni oggi" value={todaySessions.length} tone="#0ea5e9" />

        {/* Oggi */}
        <Card className="col-span-12 p-5 xl:col-span-7">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="font-semibold">Da fare oggi</h2>
            <Button size="sm" variant="ghost" icon={<Plus size={15} />} onClick={() => setEditing(newTask())}>
              Nuova
            </Button>
          </div>
          {today.length ? (
            <div className="-mx-1">
              {today.map((t) => (
                <TaskRow key={t.id} task={t} onOpen={setEditing} />
              ))}
            </div>
          ) : (
            <Empty icon={<CalendarCheck size={20} />} title="Niente in scadenza" text="Nessuna attività urgente per oggi o domani. Ottimo momento per portarti avanti." />
          )}
        </Card>

        {/* Settimana */}
        <Card className="col-span-12 p-5 xl:col-span-5">
          <div className="mb-5 flex items-center justify-between px-1">
            <h2 className="font-semibold">Questa settimana</h2>
            <span className="text-xs text-muted">minuti di focus</span>
          </div>
          <WeekChart sessions={sessions} />
          <div className="mt-5 border-t border-line pt-4">
            <div className="mb-2 px-1 text-[13px] font-medium text-muted">Ultime sessioni</div>
            {sessions.slice(0, 3).map((s) => (
              <div key={s.id} className="flex items-center justify-between px-1 py-1.5 text-sm">
                <span className="truncate">{s.taskTitle}</span>
                <span className="shrink-0 text-xs text-muted tabular">
                  {s.minutes} min · {relativeTime(s.endedAt)}
                </span>
              </div>
            ))}
            {sessions.length === 0 && <div className="px-1 text-sm text-muted">Ancora nessuna sessione. La prima è la più importante.</div>}
          </div>
        </Card>
      </div>
      <TaskEditor task={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function Stat({ icon, label, value, tone }: { icon: ReactNode; label: string; value: number; tone: string }) {
  return (
    <Card className="col-span-6 flex items-center gap-4 p-5 xl:col-span-3">
      <div className="flex size-10 items-center justify-center rounded-xl" style={{ background: `color-mix(in oklab, ${tone} 13%, transparent)`, color: tone }}>
        {icon}
      </div>
      <div>
        <div className="text-2xl font-semibold tracking-tight tabular">{value}</div>
        <div className="text-[13px] text-muted">{label}</div>
      </div>
    </Card>
  );
}
