import { BarChart3, Lightbulb, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { errorText } from "../lib/api";
import type { Insights } from "../lib/cloud";
import { weeklyInsights } from "../lib/premium";
import { formatMinutes } from "../lib/dates";
import { subjectColor } from "../lib/subjects";
import { useApp } from "../store";
import { PremiumGate } from "../components/premium";
import { Button, Card, cx, Empty, PageHeader, Ring } from "../components/ui";

const DAYS = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];

function Content() {
  const { tasks, sessions, settings, toast } = useApp();
  const [data, setData] = useState<Insights | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    try {
      setData(weeklyInsights({ tasks, sessions, dailyGoal: settings.dailyGoal }) as Insights);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!data) return <Card><Empty icon={<BarChart3 size={20} />} title={busy ? "Analizzo la tua settimana…" : "Nessun dato"} text="L'analisi usa le tue sessioni e attività." /></Card>;

  const delta = data.prevMinutes ? Math.round(((data.minutes - data.prevMinutes) / data.prevMinutes) * 100) : null;
  const heatMax = Math.max(1, ...data.heatmap.flat());
  const dayMax = Math.max(30, ...data.perDay.map((d) => d.minutes));
  const subjMax = Math.max(1, ...data.subjects.map((s) => s.minutes));

  return (
    <div className="stagger grid grid-cols-12 gap-5">
      <Card className="col-span-12 flex items-center gap-6 p-6 lg:col-span-5">
        <Ring value={data.score / 100} size={132} stroke={11}>
          <div className="text-[34px] leading-none font-semibold tabular">{data.score}</div>
          <div className="text-xs text-muted">su 100</div>
        </Ring>
        <div>
          <div className="text-[13px] font-medium text-muted">Punteggio della settimana</div>
          <div className="mt-1 text-2xl font-semibold tabular">{formatMinutes(data.minutes)}</div>
          {delta !== null && (
            <div className={cx("mt-1 flex items-center gap-1 text-sm font-medium", delta >= 0 ? "text-ok" : "text-danger")}>
              {delta >= 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />} {delta >= 0 ? "+" : ""}{delta}% vs settimana scorsa
            </div>
          )}
          <Button size="sm" variant="ghost" className="mt-2 -ml-3" icon={<RefreshCw size={14} />} onClick={load} disabled={busy}>
            Aggiorna
          </Button>
        </div>
      </Card>

      <div className="col-span-12 grid grid-cols-2 gap-3 lg:col-span-7 lg:grid-cols-4">
        {[
          ["Giorni attivi", `${data.activeDays}/7`],
          ["Obiettivo raggiunto", `${data.goalDays} giorni`],
          ["Sessioni completate", `${Math.round(data.completionRate * 100)}%`],
          ["Attività chiuse", String(data.tasksDone)],
          ["Sessioni", String(data.sessions)],
          ["Interrotte", String(data.interruptedSessions)],
          ["Giorno migliore", data.bestDay.minutes ? data.bestDay.weekday : "—"],
          ["Ora migliore", data.bestHour >= 0 ? `${data.bestHour}:00` : "—"],
        ].map(([l, v]) => (
          <Card key={l} className="p-4">
            <div className="text-lg font-semibold capitalize tabular">{v}</div>
            <div className="text-xs text-muted">{l}</div>
          </Card>
        ))}
      </div>

      <Card className="col-span-12 p-5 lg:col-span-7">
        <div className="mb-4 font-semibold">Mappa di calore · ultime 4 settimane</div>
        <div className="overflow-x-auto">
          <div className="grid min-w-[640px] grid-cols-[36px_repeat(24,1fr)] gap-[3px]">
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="text-center text-[9px] text-muted">{h % 3 === 0 ? h : ""}</span>
            ))}
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <div key={d} className="contents">
                <span className="text-[11px] leading-[18px] text-muted">{DAYS[d]}</span>
                {data.heatmap[d].map((v, h) => (
                  <span
                    key={h}
                    title={`${DAYS[d]} ${h}:00 · ${v} min`}
                    className="h-[18px] rounded-[4px]"
                    style={{ background: v ? `color-mix(in oklab, var(--accent) ${15 + (v / heatMax) * 85}%, transparent)` : "var(--surface-3)" }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card className="col-span-12 p-5 lg:col-span-5">
        <div className="mb-4 font-semibold">Giorno per giorno</div>
        <div className="flex h-[150px] items-end gap-2">
          {data.perDay.map((d) => (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
              <span className="text-[10px] text-muted tabular">{d.minutes || ""}</span>
              <div className="w-full max-w-[26px] rounded-md bg-accent/70" style={{ height: `${Math.max(3, (d.minutes / dayMax) * 110)}px` }} />
              <span className="text-[11px] text-muted capitalize">{d.weekday.slice(0, 3)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="col-span-12 p-5 lg:col-span-5">
        <div className="mb-3 font-semibold">Materie della settimana</div>
        {data.subjects.length === 0 && <p className="text-sm text-muted">Nessuna sessione questa settimana.</p>}
        <div className="space-y-2.5">
          {data.subjects.map((s) => (
            <div key={s.name}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium">{s.name}</span>
                <span className="text-muted tabular">{s.minutes} min</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full" style={{ width: `${(s.minutes / subjMax) * 100}%`, background: s.name === "Altro" ? "var(--accent)" : subjectColor(s.name) }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="col-span-12 p-5 lg:col-span-7">
        <div className="mb-3 flex items-center gap-2 font-semibold">
          <Lightbulb size={17} className="text-warn" /> Consigli per la prossima settimana
        </div>
        <ul className="space-y-2">
          {data.tips.map((t) => (
            <li key={t} className="rounded-xl bg-surface-2/60 px-4 py-2.5 text-sm text-fg-2">{t}</li>
          ))}
        </ul>
        {data.overdue.length > 0 && (
          <div className="mt-4 text-sm">
            <div className="mb-1 font-medium text-danger">Attività scadute</div>
            {data.overdue.slice(0, 5).map((o) => (
              <div key={o.id} className="text-muted">• {o.title}</div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function Review() {
  return (
    <div className="anim-fade-up">
      <PageHeader title="Analisi settimanale" subtitle="Come è andata, e cosa migliorare." />
      <PremiumGate title="Analisi settimanale dettagliata" text="Punteggio di produttività, ore migliori, mappa di calore e consigli personalizzati sono inclusi in Focus Premium.">
        <Content />
      </PremiumGate>
    </div>
  );
}
