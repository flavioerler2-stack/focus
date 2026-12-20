import { Crown, Heart, HeartOff, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { errorText } from "../lib/api";
import { cloud, euro, type AdminStats, type AdminSub, type CloudUser } from "../lib/cloud";
import { relativeTime } from "../lib/dates";
import { useApp } from "../store";
import { RoleBadge } from "../components/premium";
import { Button, Card, cx, Empty, Input, PageHeader, Segmented } from "../components/ui";

type AdminUser = CloudUser & { lastSeen: number | null; storedRole: string };

const SUB_STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: "Attivo", cls: "bg-ok/12 text-ok" },
  trialing: { label: "Prova", cls: "bg-ok/12 text-ok" },
  past_due: { label: "Pagamento fallito", cls: "bg-warn/15 text-warn" },
  canceled: { label: "Cancellato", cls: "bg-surface-3 text-muted" },
  unpaid: { label: "Non pagato", cls: "bg-danger/10 text-danger" },
  incomplete: { label: "Incompleto", cls: "bg-surface-3 text-muted" },
  incomplete_expired: { label: "Scaduto", cls: "bg-surface-3 text-muted" },
  paused: { label: "In pausa", cls: "bg-surface-3 text-muted" },
};

export function Admin() {
  const { isFounder, cloudToken, cloudUser, toast } = useApp();
  const [tab, setTab] = useState<"users" | "subs">("users");
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [subs, setSubs] = useState<AdminSub[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!cloudToken) return;
    try {
      const [u, s, st] = await Promise.all([cloud.adminUsers(cloudToken, q), cloud.adminSubs(cloudToken), cloud.adminStats(cloudToken)]);
      setUsers(u.users);
      setSubs(s.subscriptions);
      setStats(st);
    } catch (e) {
      toast(errorText(e), "error");
    }
  }, [cloudToken, q, toast]);

  useEffect(() => {
    if (!isFounder) return;
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [isFounder, load]);

  // L'interfaccia è nascosta, ma la vera protezione è sul server (403 per chi non è Founder).
  if (!isFounder) {
    return (
      <Card>
        <Empty icon={<ShieldAlert size={20} />} title="Accesso riservato" text="Questa sezione è disponibile solo per il Founder." />
      </Card>
    );
  }

  async function setRole(u: AdminUser, role: "friends" | "free") {
    setBusyId(u.id);
    try {
      await cloud.adminSetRole(cloudToken!, u.id, role);
      toast(role === "friends" ? `${u.displayName} ora è Friends 💙` : `Friends revocato a ${u.displayName}`);
      await load();
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusyId(null);
    }
  }

  const monthMax = Math.max(1, ...(stats?.revenue.months.map((m) => m.cents) ?? [1]));

  return (
    <div className="anim-fade-up">
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            Pannello Founder <RoleBadge role="founder" size="md" />
          </span>
        }
        subtitle={`Ciao ${cloudUser?.displayName}. Utenti, ruoli, abbonamenti e ricavi.`}
        actions={
          <Button icon={<RefreshCw size={16} />} onClick={load}>
            Aggiorna
          </Button>
        }
      />

      {stats && (
        <div className="stagger mb-5 grid grid-cols-12 gap-4">
          {[
            ["Utenti registrati", String(stats.users.total), `+${stats.users.signups30} negli ultimi 30 giorni`],
            ["Abbonamenti attivi", String(stats.subscriptions.active), `${stats.subscriptions.pastDue} con pagamento fallito · ${stats.subscriptions.cancelling} in disdetta`],
            ["Ricavo mensile (MRR)", euro(stats.revenue.mrrCents), `${euro(stats.revenue.last30Cents)} incassati in 30 giorni`],
            ["Ricavi totali", euro(stats.revenue.totalCents), `${stats.revenue.failed30} pagamenti falliti in 30 giorni`],
          ].map(([l, v, s]) => (
            <Card key={l} className="col-span-6 p-5 xl:col-span-3">
              <div className="text-[13px] text-muted">{l}</div>
              <div className="mt-1 text-2xl font-semibold tracking-tight tabular">{v}</div>
              <div className="mt-1 text-xs text-muted">{s}</div>
            </Card>
          ))}
          <Card className="col-span-12 p-5 xl:col-span-5">
            <div className="mb-3 font-semibold">Utenti per ruolo</div>
            {(["founder", "friends", "premium", "free"] as const).map((r) => (
              <div key={r} className="flex items-center gap-3 py-1.5">
                <span className="w-24"><RoleBadge role={r} /></span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(stats.users.byRole[r] / Math.max(1, stats.users.total)) * 100}%` }} />
                </div>
                <span className="w-8 text-right text-sm font-semibold tabular">{stats.users.byRole[r]}</span>
              </div>
            ))}
            <div className="mt-2 text-xs text-muted">{stats.users.active7} utenti attivi negli ultimi 7 giorni</div>
          </Card>
          <Card className="col-span-12 p-5 xl:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-semibold">Ricavi per mese</span>
              <span className={cx("rounded-md px-2 py-0.5 text-[11px] font-semibold", stats.billing.testMode ? "bg-warn/15 text-warn" : "bg-ok/12 text-ok")}>
                {!stats.billing.configured ? "Stripe non configurato" : stats.billing.testMode ? "Stripe · modalità test" : "Stripe · live"}
              </span>
            </div>
            <div className="flex h-[120px] items-end gap-3">
              {stats.revenue.months.map((m) => (
                <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] text-muted tabular">{m.cents ? euro(m.cents) : ""}</span>
                  <div className="w-full max-w-[40px] rounded-md bg-gradient-to-t from-amber-500/70 to-yellow-300/80" style={{ height: `${Math.max(3, (m.cents / monthMax) * 90)}px` }} />
                  <span className="text-[11px] text-muted">{m.month.slice(5)}/{m.month.slice(2, 4)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      <Card className="p-4">
        <div className="mb-3 flex items-center gap-3">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "users", label: "Utenti" },
              { value: "subs", label: "Abbonamenti" },
            ]}
          />
          {tab === "users" && (
            <div className="relative ml-auto w-72">
              <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per nome o utente…" className="pl-9" />
            </div>
          )}
        </div>

        {tab === "users" ? (
          <div>
            <div className="grid grid-cols-[1fr_110px_140px_120px_170px] gap-3 border-b border-line px-3 pb-2 text-xs font-medium text-muted">
              <span>Utente</span>
              <span>Ruolo</span>
              <span>Abbonamento</span>
              <span>Ultimo accesso</span>
              <span className="text-right">Azioni</span>
            </div>
            {users.length === 0 && <div className="p-6 text-center text-sm text-muted">Nessun utente trovato.</div>}
            {users.map((u) => (
              <div key={u.id} className="grid grid-cols-[1fr_110px_140px_120px_170px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-surface-2/60">
                <div className="min-w-0">
                  <div className="truncate font-medium">{u.displayName}</div>
                  <div className="truncate text-xs text-muted">@{u.username}</div>
                </div>
                <span><RoleBadge role={u.role} /></span>
                <span className="text-xs">
                  {u.subscription ? (
                    <span className={cx("rounded-md px-1.5 py-0.5 font-medium", SUB_STATUS[u.subscription.status]?.cls ?? "bg-surface-3")}>{SUB_STATUS[u.subscription.status]?.label ?? u.subscription.status}</span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </span>
                <span className="text-xs text-muted">{u.lastSeen ? relativeTime(u.lastSeen) : "mai"}</span>
                <span className="flex justify-end">
                  {u.storedRole === "founder" ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted"><Crown size={13} /> Tu</span>
                  ) : u.storedRole === "friends" ? (
                    <Button size="sm" variant="danger" icon={<HeartOff size={14} />} disabled={busyId === u.id} onClick={() => setRole(u, "free")}>
                      Revoca Friends
                    </Button>
                  ) : (
                    <Button size="sm" variant="soft" icon={<Heart size={14} />} disabled={busyId === u.id} onClick={() => setRole(u, "friends")}>
                      Rendi Friends
                    </Button>
                  )}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-[1fr_150px_100px_150px_120px] gap-3 border-b border-line px-3 pb-2 text-xs font-medium text-muted">
              <span>Utente</span>
              <span>Stato</span>
              <span>Importo</span>
              <span>Fine periodo</span>
              <span>Aggiornato</span>
            </div>
            {subs.length === 0 && <div className="p-6 text-center text-sm text-muted">Ancora nessun abbonamento.</div>}
            {subs.map((s) => (
              <div key={s.id} className="grid grid-cols-[1fr_150px_100px_150px_120px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-surface-2/60">
                <div className="min-w-0">
                  <div className="truncate font-medium">{s.displayName}</div>
                  <div className="truncate text-xs text-muted">@{s.username}</div>
                </div>
                <span className="text-xs">
                  <span className={cx("rounded-md px-1.5 py-0.5 font-medium", SUB_STATUS[s.status]?.cls ?? "bg-surface-3")}>{SUB_STATUS[s.status]?.label ?? s.status}</span>
                  {s.cancelAtPeriodEnd && <span className="ml-1 text-muted">· in disdetta</span>}
                </span>
                <span className="tabular">{euro(s.amountCents)}/mese</span>
                <span className="text-xs text-muted">{s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleDateString("it-IT") : "—"}</span>
                <span className="text-xs text-muted">{relativeTime(s.updatedAt)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
