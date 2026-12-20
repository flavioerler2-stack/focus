import { getCurrentWindow } from "@tauri-apps/api/window";
import { Check, Expand, Minimize2, Pause, Play, Shrink, SkipForward } from "lucide-react";
import { useEffect, useState } from "react";
import { clock } from "../lib/dates";
import { MODE_LABEL, useCurrentFocus } from "../pages/FocusPage";
import { timerLeft } from "../store";

async function setFullscreen(v: boolean) {
  try {
    await getCurrentWindow().setFullscreen(v);
  } catch (e) {
    console.error(e);
  }
}

/** Modalità senza distrazioni: solo l'attività corrente e il tempo. */
export function Immersive() {
  const { timer, now, setImmersive, pauseTimer, resumeTimer, startFocus, skipPhase, task, step, completeStep } = useCurrentFocus();
  const [full, setFull] = useState(false);
  const left = timerLeft(timer, now);
  const progress = 1 - left / timer.total;
  const isBreak = timer.mode !== "focus";

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") exit();
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  });

  async function exit() {
    if (full) await setFullscreen(false);
    setImmersive(false);
  }

  function toggle() {
    if (timer.running) pauseTimer();
    else if (timer.startedAt || isBreak) resumeTimer();
    else startFocus(timer.taskId, step?.id ?? null, Math.round(timer.total / 60));
  }

  return (
    <div className="anim-fade-in fixed inset-0 z-[80] flex flex-col items-center justify-center overflow-hidden bg-bg">
      <div
        className="anim-breathe pointer-events-none absolute size-[720px] rounded-full"
        style={{ background: `radial-gradient(circle, color-mix(in oklab, ${isBreak ? "var(--ok)" : "var(--accent)"} 16%, transparent), transparent 65%)` }}
      />
      <div className="absolute top-5 right-5 flex gap-2">
        <button
          className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-fg"
          onClick={async () => {
            await setFullscreen(!full);
            setFull(!full);
          }}
        >
          {full ? <Shrink size={16} /> : <Expand size={16} />} {full ? "Esci da schermo intero" : "Schermo intero"}
        </button>
        <button className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-fg" onClick={exit}>
          <Minimize2 size={16} /> Esci (Esc)
        </button>
      </div>

      <div className="relative flex flex-col items-center text-center">
        <div className="text-sm font-medium tracking-[0.2em] text-muted uppercase">{MODE_LABEL[timer.mode]}</div>
        <div className="mt-4 max-w-3xl px-8 text-[28px] leading-tight font-semibold tracking-[-0.02em]">
          {isBreak ? "Respira. Alzati, bevi un bicchiere d'acqua." : step?.title ?? task?.title ?? "Sessione libera"}
        </div>
        {!isBreak && step && task && <div className="mt-2 text-muted">{task.title}</div>}
        <div className="mt-10 text-[clamp(96px,16vw,200px)] leading-none font-semibold tracking-[-0.05em] tabular">{clock(left)}</div>
        <div className="mt-8 h-1 w-80 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${progress * 100}%`, background: isBreak ? "var(--ok)" : "var(--accent)" }} />
        </div>
        <div className="mt-10 flex items-center gap-4">
          <button
            onClick={toggle}
            aria-label={timer.running ? "Pausa" : "Avvia"}
            className="flex size-16 items-center justify-center rounded-full bg-accent text-on-accent transition hover:scale-105 active:scale-95"
          >
            {timer.running ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" className="ml-1" />}
          </button>
          <button onClick={skipPhase} aria-label="Salta fase" className="flex size-12 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-fg">
            <SkipForward size={20} />
          </button>
          {task && !isBreak && (
            <button onClick={completeStep} className="flex h-12 items-center gap-2 rounded-full border border-line px-5 text-sm font-medium transition hover:border-accent hover:text-accent">
              <Check size={16} /> {step ? "Passo fatto" : "Attività fatta"}
            </button>
          )}
        </div>
      </div>
      <div className="absolute bottom-6 text-xs text-muted">Spazio per pausa/avvio · Esc per uscire</div>
    </div>
  );
}
