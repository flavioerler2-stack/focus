import { BarChart3, BrainCircuit, CalendarRange, Compass, Crown, Gem, LayoutDashboard, ListChecks, Lock, LogOut, Settings as SettingsIcon, Sparkles, Timer } from "lucide-react";
import { RoleBadge } from "./premium";
import { PAYMENTS_ENABLED } from "../lib/cloud";
import type { ReactNode } from "react";
import { api } from "../lib/api";
import { clock } from "../lib/dates";
import { timerLeft, useApp, type Page } from "../store";
import { Avatar, cx } from "./ui";

const NAV: { id: Page; label: string; icon: ReactNode; hint: string }[] = [
  { id: "dashboard", label: "Oggi", icon: <LayoutDashboard size={18} />, hint: "Ctrl+1" },
  { id: "dump", label: "Brain Dump", icon: <BrainCircuit size={18} />, hint: "Ctrl+2" },
  { id: "assistant", label: "Da dove inizio?", icon: <Compass size={18} />, hint: "Ctrl+3" },
  { id: "focus", label: "Focus", icon: <Timer size={18} />, hint: "Ctrl+4" },
  { id: "tasks", label: "Attività", icon: <ListChecks size={18} />, hint: "Ctrl+5" },
];

const PREMIUM_NAV: { id: Page; label: string; icon: ReactNode }[] = [
  { id: "planner", label: "Pianificatore", icon: <CalendarRange size={18} /> },
  { id: "review", label: "Analisi", icon: <BarChart3 size={18} /> },
];

function NavButton({ active, onClick, icon, label, right }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; right?: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        "group relative flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition-all",
        active ? "bg-accent-soft text-accent" : "text-fg-2 hover:bg-surface-2 hover:text-fg",
      )}
    >
      {active && <span className="absolute top-2 bottom-2 -left-3 w-[3px] rounded-r-full bg-accent" />}
      <span className={cx("transition-transform group-hover:scale-110", active ? "text-accent" : "text-muted group-hover:text-fg")}>{icon}</span>
      <span className="flex-1 text-left">{label}</span>
      {right}
    </button>
  );
}

export function Sidebar() {
  const { page, go, user, setUser, tasks, timer, now, cloudUser, isPremium, isFounder } = useApp();
  const open = tasks.filter((t) => t.status !== "done").length;
  const timerActive = timer.running || timer.startedAt !== null;

  return (
    <aside className="flex w-[244px] shrink-0 flex-col overflow-y-auto border-r border-line bg-surface/60 px-3 pt-5 pb-3 backdrop-blur">
      <div className="mb-7 flex items-center gap-2.5 px-2.5">
        <div className="flex size-8 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#7c6cff] to-[#4338ca] shadow-[0_6px_16px_-6px_#5b4ff0]">
          <div className="size-3 rounded-full border-[2.5px] border-white" />
        </div>
        <div className="text-[17px] font-semibold tracking-[-0.02em]">Focus</div>
      </div>

      <nav className="flex flex-col gap-0.5">
        {NAV.map((n) => {
          const active = page === n.id;
          return (
            <button
              key={n.id}
              onClick={() => go(n.id)}
              title={n.hint}
              className={cx(
                "group relative flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition-all",
                active ? "bg-accent-soft text-accent" : "text-fg-2 hover:bg-surface-2 hover:text-fg",
              )}
            >
              {active && <span className="absolute top-2 bottom-2 -left-3 w-[3px] rounded-r-full bg-accent" />}
              <span className={cx("transition-transform group-hover:scale-110", active ? "text-accent" : "text-muted group-hover:text-fg")}>{n.icon}</span>
              <span className="flex-1 text-left">{n.label}</span>
              {n.id === "tasks" && open > 0 && (
                <span className="rounded-md bg-surface-3 px-1.5 text-[11px] font-semibold text-muted tabular">{open}</span>
              )}
              {n.id === "focus" && timerActive && (
                <span className={cx("rounded-md px-1.5 text-[11px] font-semibold tabular", timer.running ? "bg-accent text-on-accent" : "bg-surface-3 text-muted")}>
                  {clock(timerLeft(timer, now))}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-6 mb-1.5 flex items-center gap-2 px-3 text-[11px] font-semibold tracking-wider text-muted uppercase">
        {PAYMENTS_ENABLED ? "Premium" : "Strumenti"} {PAYMENTS_ENABLED && isPremium && <Gem size={11} className="text-violet-500" />}
      </div>
      <nav className="flex flex-col gap-0.5">
        {PREMIUM_NAV.map((n) => (
          <NavButton key={n.id} active={page === n.id} onClick={() => go(n.id)} icon={n.icon} label={n.label} right={!isPremium && <Lock size={13} className="text-muted/70" />} />
        ))}
        {isFounder && <NavButton active={page === "admin"} onClick={() => go("admin")} icon={<Crown size={18} />} label="Pannello Founder" />}
      </nav>

      <div className="mt-auto flex flex-col gap-0.5">
        {!isPremium && (
          <button
            onClick={() => go("premium")}
            className="group mb-2 overflow-hidden rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 p-3.5 text-left text-white shadow-[0_10px_28px_-12px_#7c3aed] transition hover:brightness-110"
          >
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <Sparkles size={15} /> Passa a Premium
            </div>
            <div className="mt-0.5 text-xs text-white/80">Pianificatore, analisi e altro · 4,99 €/mese</div>
          </button>
        )}
        {isPremium && (
          <NavButton active={page === "premium"} onClick={() => go("premium")} icon={<Gem size={18} />} label={PAYMENTS_ENABLED ? "Il tuo piano" : "Account Focus"} />
        )}
        <button
          onClick={() => go("settings")}
          className={cx(
            "flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition-all",
            page === "settings" ? "bg-accent-soft text-accent" : "text-fg-2 hover:bg-surface-2 hover:text-fg",
          )}
        >
          <SettingsIcon size={18} className={page === "settings" ? "" : "text-muted"} />
          Impostazioni
        </button>
        <div className="mt-2 flex items-center gap-3 rounded-xl border border-line bg-surface px-2.5 py-2">
          <Avatar name={user.displayName} color={user.avatarColor} size={32} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold">{user.displayName}</div>
            <div className="mt-0.5">{cloudUser ? <RoleBadge role={cloudUser.role} /> : <span className="text-xs text-muted">@{user.username}</span>}</div>
          </div>
          <button
            title="Esci"
            aria-label="Esci"
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-fg"
            onClick={async () => {
              await api.logout();
              setUser(null);
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}
