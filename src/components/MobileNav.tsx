import { useState, type ReactNode } from "react";
import {
  BarChart3,
  BrainCircuit,
  CalendarRange,
  Compass,
  Crown,
  Gem,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Settings as SettingsIcon,
  Timer,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { clock } from "../lib/dates";
import { timerLeft, useApp, type Page } from "../store";
import { Avatar, cx } from "./ui";
import { RoleBadge } from "./premium";

const TABS: { id: Page; label: string; icon: ReactNode }[] = [
  { id: "dashboard", label: "Oggi", icon: <LayoutDashboard size={21} /> },
  { id: "dump", label: "Dump", icon: <BrainCircuit size={21} /> },
  { id: "focus", label: "Focus", icon: <Timer size={21} /> },
  { id: "tasks", label: "Attività", icon: <ListChecks size={21} /> },
];

/** Barra in alto + barra in basso per i telefoni (sotto i 768 px). */
export function MobileTopBar() {
  const { timer, now, go } = useApp();
  const active = timer.running || timer.startedAt !== null;
  return (
    <header className="safe-top sticky top-0 z-30 flex items-center gap-2.5 border-b border-line bg-bg/85 px-4 pb-3 backdrop-blur md:hidden">
      <div className="flex size-7 items-center justify-center rounded-[9px] bg-gradient-to-br from-[#7c6cff] to-[#4338ca]">
        <div className="size-2.5 rounded-full border-[2px] border-white" />
      </div>
      <div className="flex-1 text-[16px] font-semibold tracking-[-0.02em]">Focus</div>
      {active && (
        <button
          onClick={() => go("focus")}
          className={cx("rounded-lg px-2 py-1 text-xs font-semibold tabular", timer.running ? "bg-accent text-on-accent" : "bg-surface-3 text-muted")}
        >
          {clock(timerLeft(timer, now))}
        </button>
      )}
    </header>
  );
}

export function MobileNav() {
  const { page, go, user, setUser, cloudUser, isFounder } = useApp();
  const [more, setMore] = useState(false);
  const inMore = !TABS.some((t) => t.id === page);

  const nav = (p: Page) => {
    setMore(false);
    go(p);
  };

  const extra: { id: Page; label: string; icon: ReactNode }[] = [
    { id: "assistant", label: "Da dove inizio?", icon: <Compass size={19} /> },
    { id: "planner", label: "Pianificatore", icon: <CalendarRange size={19} /> },
    { id: "review", label: "Analisi", icon: <BarChart3 size={19} /> },
    ...(isFounder ? [{ id: "admin" as Page, label: "Pannello Founder", icon: <Crown size={19} /> }] : []),
    { id: "premium", label: "Account Focus", icon: <Gem size={19} /> },
    { id: "settings", label: "Impostazioni", icon: <SettingsIcon size={19} /> },
  ];

  return (
    <>
      {more && (
        <div className="fixed inset-0 z-40 md:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
          <div
            className="safe-bottom anim-fade-up absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-line bg-surface px-4 pt-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-surface-3" />
            <div className="mb-3 flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5">
              <Avatar name={user.displayName} color={user.avatarColor} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{user.displayName}</div>
                <div className="mt-0.5">{cloudUser ? <RoleBadge role={cloudUser.role} /> : <span className="text-xs text-muted">@{user.username}</span>}</div>
              </div>
              <button aria-label="Chiudi" className="rounded-lg p-2 text-muted" onClick={() => setMore(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {extra.map((e) => (
                <button
                  key={e.id}
                  onClick={() => nav(e.id)}
                  className={cx(
                    "flex items-center gap-2.5 rounded-2xl px-3.5 py-3.5 text-left text-[14px] font-medium",
                    page === e.id ? "bg-accent-soft text-accent" : "bg-surface-2/70 text-fg-2",
                  )}
                >
                  <span className={page === e.id ? "text-accent" : "text-muted"}>{e.icon}</span>
                  {e.label}
                </button>
              ))}
            </div>
            <button
              className="mt-3 mb-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-medium text-muted"
              onClick={async () => {
                await api.logout();
                setUser(null);
              }}
            >
              <LogOut size={16} /> Esci
            </button>
          </div>
        </div>
      )}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/90 backdrop-blur md:hidden">
        <div className="grid grid-cols-5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => nav(t.id)}
              className={cx("flex flex-col items-center gap-1 pt-2.5 pb-2 text-[11px] font-medium", page === t.id ? "text-accent" : "text-muted")}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
          <button
            onClick={() => setMore(!more)}
            className={cx("flex flex-col items-center gap-1 pt-2.5 pb-2 text-[11px] font-medium", inMore || more ? "text-accent" : "text-muted")}
          >
            <Menu size={21} />
            Altro
          </button>
        </div>
      </nav>
    </>
  );
}
