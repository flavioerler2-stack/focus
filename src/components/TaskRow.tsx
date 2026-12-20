import { Check, Clock, Play } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { Task } from "../lib/api";
import { daysUntil, dueLabel, formatMinutes } from "../lib/dates";
import { useApp } from "../store";
import { cx, IconButton, PriorityBadge, SubjectTag } from "./ui";

export function TaskRow({ task, onOpen, compact }: { task: Task; onOpen: (t: Task) => void; compact?: boolean }) {
  const { saveTask, startFocus, toast } = useApp();
  const [popping, setPopping] = useState(false);
  const done = task.status === "done";
  const stepsDone = task.steps.filter((s) => s.done).length;
  const days = daysUntil(task.dueDate);

  async function toggle(e: MouseEvent) {
    e.stopPropagation();
    setPopping(true);
    setTimeout(() => setPopping(false), 400);
    await saveTask({ ...task, status: done ? "todo" : "done", completedAt: done ? null : Date.now() });
    if (!done) toast("Fatto! Un passo in più ✨");
  }

  return (
    <div
      onClick={() => onOpen(task)}
      className={cx(
        "group flex cursor-pointer items-center gap-3 rounded-xl px-3 transition-colors hover:bg-surface-2/70",
        compact ? "py-2" : "py-2.5",
      )}
    >
      <button
        onClick={toggle}
        aria-label={done ? "Segna come da fare" : "Segna come fatta"}
        className={cx(
          "flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-all",
          done ? "border-accent bg-accent text-on-accent" : "border-muted/50 hover:border-accent",
          popping && "anim-pop",
        )}
      >
        {done && <Check size={12} strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <div className={cx("line-clamp-2 text-[14px] font-medium md:truncate", done && "text-muted line-through")}>{task.title}</div>
        {!compact && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <SubjectTag name={task.subject} />
            {task.project && <span className="rounded-md bg-surface-3/70 px-1.5 py-0.5 text-[11px]">{task.project}</span>}
            {task.steps.length > 0 && <span className="tabular">{stepsDone}/{task.steps.length} passi</span>}
          </div>
        )}
      </div>
      {!done && (
        <span className="hidden sm:contents">
          <PriorityBadge p={task.priority} />
        </span>
      )}
      {task.dueDate && (
        <span className={cx("shrink-0 text-right text-xs tabular md:w-20", days !== null && days < 0 && !done ? "font-medium text-danger" : days === 0 ? "font-medium text-accent" : "text-muted")}>
          {dueLabel(task.dueDate)}
        </span>
      )}
      <span className="hidden w-16 items-center justify-end gap-1 text-xs text-muted tabular lg:flex">
        <Clock size={12} />
        {formatMinutes(task.estimateMin)}
      </span>
      {!done && (
        <IconButton
          label="Inizia a concentrarti"
          className="md:opacity-0 md:group-hover:opacity-100"
          onClick={(e) => {
            e.stopPropagation();
            startFocus(task.id, task.steps.find((s) => !s.done)?.id ?? null);
          }}
        >
          <Play size={15} />
        </IconButton>
      )}
    </div>
  );
}
