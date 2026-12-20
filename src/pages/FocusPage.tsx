import { Check, Coffee, Maximize2, Pause, Play, RotateCcw, SkipForward, Target, Timer } from "lucide-react";
import { useMemo } from "react";
import { clock, DAY, formatMinutes, relativeTime, startOfDay } from "../lib/dates";
import { bySubject, focusMinutes, pomodoros, sessionsOn, streak } from "../lib/stats";
import { subjectColor } from "../lib/subjects";
import { timerLeft, useApp, type TimerMode } from "../store";
import { Button, Card, cx, IconButton, PageHeader, Ring, Segmented, Select } from "../components/ui";
import { WeekChart } from "../components/WeekChart";

export const MODE_LABEL: Record<TimerMode, string> = { focus: "Concentrazione", short: "Pausa breve", long: "Pausa lunga" };

export function useCurrentFocus() {
  const app = useApp();
  const { tasks, timer, saveTask, setTimerTask, toast } = app;
  const task = tasks.find((t) => t.id === timer.taskId) ?? null;
  const step = task?.steps.find((s) => s.id === timer.stepId) ?? task?.steps.find((s) => !s.done) ?? null;

  async function completeStep() {
    if (!task) return;
    if (step) {
      const steps = task.steps.map((s) => (s.id === step.id ? { ...s, done: true } : s));
      const allDone = steps.every((s) => s.done);
      const saved = await saveTask({ ...task, steps, status: allDone ? "done" : task.status, completedAt: allDone ? Date.now() : null });
      const next = steps.find((s) => !s.done);
      setTimerTask(task.id, next?.id ?? null);
      toast(allDone ? "Attività completata! 🎉" : "Passo completato, avanti il prossimo");
      return saved;
    }
    await saveTask({ ...task, status: "done", completedAt: Date.now() });
    toast("Attività completata! 🎉");
  }
  return { ...app, task, step, completeStep };
}

export function FocusPage() {
  const { tasks, sessions, timer, now, settings, startFocus, setTimerTask, pauseTimer, resumeTimer, resetTimer, skipPhase, setMode, setImmersive, task, step, completeStep } = useCurrentFocus();
  const left = timerLeft(timer, now);
  const progress = 1 - left / timer.total;
  const open = tasks.filter((t) => t.status !== "done");
  const isBreak = timer.mode !== "focus";

  const today = sessionsOn(sessions, new Date());
  const weekSessions = useMemo(() => sessions.filter((s) => s.startedAt >= startOfDay().getTime() - 6 * DAY), [sessions]);
  const subjects = useMemo(() => bySubject(weekSessions, tasks).slice(0, 5), [weekSessions, tasks]);
  const subjMax = Math.max(1, ...subjects.map(([, m]) => m));
  const weekMin = focusMinutes(weekSessions);
  const completedRatio = sessions.length ? Math.round((sessions.filter((s) => s.completed).length / sessions.length) * 100) : 0;

  function toggle() {
    if (timer.running) pauseTimer();
    else if (timer.startedAt) resumeTimer();
    else if (timer.mode === "focus") startFocus(timer.taskId, step?.id ?? null, Math.round(timer.total / 60));
    else resumeTimer();
  }

  return (
    <div className="anim-fade-up">
      <PageHeader
        title="Focus"
        subtitle="Una cosa alla volta. Il resto può aspettare."
        actions={
          <Button icon={<Maximize2 size={16} />} onClick={() => setImmersive(true)}>
            Modalità immersiva
          </Button>
        }
      />
      <div className="grid grid-cols-12 gap-5">
        <Card className="col-span-12 flex flex-col items-center p-8 xl:col-span-7">
          <Segmented<TimerMode>
            value={timer.mode}
            onChange={setMode}
            options={[
              { value: "focus", label: "Concentrazione" },
              { value: "short", label: "Pausa breve" },
              { value: "long", label: "Pausa lunga" },
            ]}
          />
          <div className="relative my-9">
            {timer.running && <div className="anim-breathe absolute inset-[-18px] rounded-full bg-accent/10 blur-xl" />}
            <Ring value={progress} size={280} stroke={12} color={isBreak ? "var(--ok)" : "var(--accent)"}>
              <div className="text-[64px] leading-none font-semibold tracking-[-0.04em] tabular">{clock(left)}</div>
              <div className="mt-2 flex items-center gap-1.5 text-sm text-muted">
                {isBreak ? <Coffee size={14} /> : <Timer size={14} />}
                {MODE_LABEL[timer.mode]} · {timer.cycle % settings.longEvery}/{settings.longEvery}
              </div>
            </Ring>
          </div>
          <div className="flex items-center gap-3">
            <IconButton label="Ricomincia" className="size-11 rounded-full" onClick={resetTimer}>
              <RotateCcw size={18} />
            </IconButton>
            <button
              onClick={toggle}
              aria-label={timer.running ? "Pausa" : "Avvia"}
              className="flex size-16 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_12px_30px_-10px_var(--accent)] transition hover:scale-105 active:scale-95"
            >
              {timer.running ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" className="ml-1" />}
            </button>
            <IconButton label="Salta fase" className="size-11 rounded-full" onClick={skipPhase}>
              <SkipForward size={18} />
            </IconButton>
          </div>

          <div className="mt-9 w-full max-w-md">
            <div className="mb-1.5 text-[13px] font-medium text-muted">Su cosa ti concentri?</div>
            <Select value={timer.taskId ?? ""} onChange={(e) => setTimerTask(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Sessione libera</option>
              {open.map((t) => (
                <option key={t.id} value={t.id!}>
                  {t.title}
                </option>
              ))}
            </Select>
            {task && (
              <div className="anim-fade-in mt-3 flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3">
                <Target size={18} className="shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-muted">{step ? "Passo attuale" : "Attività"}</div>
                  <div className="truncate text-sm font-medium">{step ? step.title : task.title}</div>
                </div>
                <Button size="sm" variant="soft" icon={<Check size={14} />} onClick={completeStep}>
                  Fatto
                </Button>
              </div>
            )}
          </div>
        </Card>

        <div className="col-span-12 space-y-5 xl:col-span-5">
          <div className="grid grid-cols-3 gap-3">
            <MiniStat label="Pomodori oggi" value={`${pomodoros(today)}/${settings.dailyGoal}`} />
            <MiniStat label="Minuti oggi" value={String(focusMinutes(today))} />
            <MiniStat label="Giorni di fila" value={String(streak(sessions))} />
          </div>
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-semibold">Ultimi 7 giorni</span>
              <span className="text-xs text-muted">{formatMinutes(weekMin)} · {completedRatio}% completate</span>
            </div>
            <WeekChart sessions={sessions} height={100} />
          </Card>
          <Card className="p-5">
            <div className="mb-3 font-semibold">Per materia (7 giorni)</div>
            {subjects.length === 0 && <p className="text-sm text-muted">Le statistiche compaiono dopo la prima sessione.</p>}
            <div className="space-y-2.5">
              {subjects.map(([name, m]) => (
                <div key={name}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium">{name}</span>
                    <span className="text-muted tabular">{m} min</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                    <div className="h-full rounded-full transition-all duration-700" style={{ width: `${(m / subjMax) * 100}%`, background: subjectColor(name === "Altro" ? "" : name) === "var(--muted)" ? "var(--accent)" : subjectColor(name) }} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <div className="mb-2 font-semibold">Sessioni recenti</div>
            {sessions.slice(0, 5).map((s) => (
              <div key={s.id} className="flex items-center gap-3 py-1.5 text-sm">
                <span className={cx("size-2 shrink-0 rounded-full", s.completed ? "bg-ok" : "bg-warn")} title={s.completed ? "Completata" : "Interrotta"} />
                <span className="flex-1 truncate">{s.taskTitle}</span>
                <span className="text-xs text-muted tabular">
                  {s.minutes} min · {relativeTime(s.endedAt)}
                </span>
              </div>
            ))}
            {sessions.length === 0 && <p className="text-sm text-muted">Nessuna sessione ancora.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <div className="text-xl font-semibold tabular">{value}</div>
      <div className="mt-0.5 text-xs text-muted">{label}</div>
    </Card>
  );
}
