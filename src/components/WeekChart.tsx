import type { Session } from "../lib/api";
import { last7 } from "../lib/stats";
import { cx } from "./ui";

export function WeekChart({ sessions, height = 120 }: { sessions: Session[]; height?: number }) {
  const days = last7(sessions);
  const max = Math.max(30, ...days.map((d) => d.minutes));
  return (
    <div className="flex items-end gap-2.5" style={{ height: height + 22 }}>
      {days.map((d) => (
        <div key={d.key} className="group flex flex-1 flex-col items-center gap-1.5">
          <div className="relative flex w-full flex-1 items-end justify-center" style={{ height }}>
            <div className="pointer-events-none absolute -top-1 rounded-md bg-fg px-1.5 py-0.5 text-[11px] font-medium text-bg opacity-0 transition group-hover:-top-3 group-hover:opacity-100 tabular">
              {d.minutes} min
            </div>
            <div
              className={cx("w-full max-w-[28px] rounded-[7px] transition-all duration-700", d.today ? "bg-accent" : "bg-accent/25 group-hover:bg-accent/40")}
              style={{ height: `${Math.max(4, (d.minutes / max) * height)}px` }}
            />
          </div>
          <span className={cx("text-[11px] capitalize", d.today ? "font-semibold text-fg" : "text-muted")}>{d.label}</span>
        </div>
      ))}
    </div>
  );
}
