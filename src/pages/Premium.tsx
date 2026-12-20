import { openUrl as tauriOpen } from "@tauri-apps/plugin-opener";
const openUrl = (u: string) => ((window as any).__FOCUS_WEB__ ? Promise.resolve(void window.open(u, "_blank")) : tauriOpen(u));
import { BarChart3, Bot, CalendarRange, Check, Cloud, CreditCard, Gem, LogOut, Minus, Palette, RefreshCw, Sparkles, Workflow } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { errorText as _e } from "../lib/api";
import { cloud, PAYMENTS_ENABLED, type CloudUser } from "../lib/cloud";
import { useApp } from "../store";
import { RoleBadge } from "../components/premium";
import { Avatar, Button, Card, cx, Input, Label, Segmented } from "../components/ui";

const FEATURES: { icon: ReactNode; title: string; text: string }[] = [
  { icon: <CalendarRange size={20} />, title: "Pianificazione intelligente", text: "Distribuisce le attività nei prossimi giorni rispettando scadenze, priorità e il tempo che hai ogni giorno." },
  { icon: <Bot size={20} />, title: "Coach di studio avanzato", text: "Dai la data della verifica e gli argomenti: crea un piano giorno per giorno con ripassi dilazionati e simulazione finale." },
  { icon: <BarChart3 size={20} />, title: "Analisi settimanale", text: "Punteggio di produttività, confronto con la settimana scorsa, ore migliori, mappa di calore e consigli personali." },
  { icon: <Workflow size={20} />, title: "Automazioni personali", text: "Attività ricorrenti, scadute spostate a oggi, passi completati a fine pomodoro, riepilogo serale." },
  { icon: <Palette size={20} />, title: "Personalizzazione avanzata", text: "Sette colori d'accento per rendere Focus davvero tuo, in chiaro e in scuro." },
  { icon: <Cloud size={20} />, title: "Sincronizzazione cloud", text: "Salva attività, sessioni e pensieri sul cloud e ripristinali su un altro PC." },
];

const COMPARE: { label: string; free: boolean | string; premium: boolean | string }[] = [
  { label: "Attività, Brain Dump e materie", free: true, premium: true },
  { label: "Assistente “Da dove inizio?”", free: true, premium: true },
  { label: "Timer Pomodoro e modalità immersiva", free: true, premium: true },
  { label: "Statistiche di base (7 giorni)", free: true, premium: true },
  { label: "Tema chiaro / scuro e notifiche", free: true, premium: true },
  { label: "Pianificazione intelligente della settimana", free: false, premium: true },
  { label: "Coach di studio per le verifiche", free: false, premium: true },
  { label: "Analisi settimanale e mappa di calore", free: false, premium: true },
  { label: "Automazioni personali", free: false, premium: true },
  { label: "Colori d'accento", free: "1", premium: "7" },
  { label: "Sincronizzazione e backup cloud", free: false, premium: true },
];

function Cell({ v }: { v: boolean | string }) {
  if (typeof v === "string") return <span className="text-sm font-semibold tabular">{v}</span>;
  return v ? <Check size={17} className="mx-auto text-accent" strokeWidth={2.5} /> : <Minus size={17} className="mx-auto text-muted/60" />;
}

export function AccountForm({ onDone }: { onDone?: (u: CloudUser) => void }) {
  const { user, setCloud, toast } = useApp();
  const [mode, setMode] = useState<"register" | "login">("register");
  const [username, setUsername] = useState(user.username);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = mode === "register" ? await cloud.register(username, user.displayName, password) : await cloud.login(username, password);
      await setCloud(r.token, r.user);
      toast(mode === "register" ? "Account Focus creato" : "Account collegato");
      onDone?.(r.user);
    } catch (err) {
      setError(_e(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Segmented
        className="w-full"
        value={mode}
        onChange={(v) => { setMode(v); setError(""); }}
        options={[
          { value: "register", label: "Crea account" },
          { value: "login", label: "Ho già un account" },
        ]}
      />
      <div>
        <Label>Nome utente online</Label>
        <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
      </div>
      <div>
        <Label hint={mode === "register" ? "almeno 8 caratteri" : undefined}>Password</Label>
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "register" ? "new-password" : "current-password"} />
      </div>
      {error && <div className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>}
      <Button type="submit" variant="primary" className="w-full" disabled={busy || !username || !password}>
        {busy ? "Un momento…" : mode === "register" ? "Crea account Focus" : "Accedi"}
      </Button>
      <p className="text-center text-xs text-muted">L'account online serve per abbonamento, ruoli e cloud. I tuoi dati restano anche sul PC.</p>
    </form>
  );
}

/** Focus gratis: pagina dell'account online (badge, collegamento) senza prezzi né abbonamenti. */
function FreeAccountPage() {
  const { cloudUser, refreshCloud, disconnectCloud, toast, user, go } = useApp();
  return (
    <div className="anim-fade-up">
      <div className="relative mb-8 overflow-hidden rounded-3xl border border-line bg-surface p-10 shadow-card">
        <div className="anim-breathe pointer-events-none absolute -top-32 -right-20 size-[460px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--accent)_24%,transparent),transparent_65%)]" />
        <div className="relative max-w-2xl">
          <h1 className="text-[36px] leading-[1.1] font-semibold tracking-[-0.03em]">
            Focus è gratis. <span className="bg-gradient-to-r from-violet-500 to-indigo-500 bg-clip-text text-transparent">Tutto incluso.</span>
          </h1>
          <p className="mt-3 text-[16px] leading-relaxed text-fg-2">
            Pianificatore, coach per le verifiche, analisi settimanale, automazioni, colori e backup online: tutto sbloccato, per tutti.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-12 gap-5">
        <Card className="col-span-12 p-6 xl:col-span-5">
          {!cloudUser ? (
            <>
              <div className="mb-1 font-semibold">Collega il tuo account Focus</div>
              <p className="mb-5 text-sm text-muted">L'account online serve per il backup nel cloud e per il tuo badge.</p>
              <AccountForm />
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <Avatar name={cloudUser.displayName} color={user.avatarColor} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-semibold">
                    {cloudUser.displayName} <RoleBadge role={cloudUser.role} size="md" />
                  </div>
                  <div className="text-sm text-muted">@{cloudUser.username} · account online</div>
                </div>
              </div>
              <div className="rounded-2xl border border-line bg-surface-2/50 p-4 text-sm">
                {cloudUser.role === "founder"
                  ? "Sei il Founder: puoi gestire gli utenti e dare o togliere il badge Friends dal Pannello Founder."
                  : cloudUser.role === "friends"
                    ? "Fai parte dei Friends di Focus. 💙"
                    : "Account collegato. Puoi fare il backup dei tuoi dati da Impostazioni → Sincronizzazione cloud."}
              </div>
              <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                {cloudUser.role === "founder" && (
                  <Button size="sm" variant="soft" onClick={() => go("admin")}>
                    Pannello Founder
                  </Button>
                )}
                <Button size="sm" variant="ghost" icon={<RefreshCw size={14} />} onClick={() => refreshCloud().then(() => toast("Stato aggiornato"))}>
                  Aggiorna stato
                </Button>
                <Button size="sm" variant="ghost" icon={<LogOut size={14} />} onClick={disconnectCloud}>
                  Scollega account
                </Button>
              </div>
            </div>
          )}
        </Card>
        <div className="stagger col-span-12 grid grid-cols-1 gap-4 md:grid-cols-2 xl:col-span-7">
          {FEATURES.map((f) => (
            <Card key={f.title} className="p-5">
              <div className="mb-3 flex size-9 items-center justify-center rounded-xl bg-accent-soft text-accent">{f.icon}</div>
              <div className="text-sm font-semibold">{f.title}</div>
              <p className="mt-1 text-xs leading-relaxed text-muted">{f.text}</p>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PremiumPage() {
  if (!PAYMENTS_ENABLED) return <FreeAccountPage />;
  return <PaidPremiumPage />;
}

function PaidPremiumPage() {
  const { cloudUser, cloudToken, isPremium, refreshCloud, disconnectCloud, toast, user } = useApp();
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [health, setHealth] = useState<{ billing: boolean; testMode: boolean } | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    cloud.health().then(setHealth).catch(() => setHealth(null));
    return () => {
      if (poll.current) clearInterval(poll.current);
    };
  }, []);

  // Dopo il checkout: controlla ogni 4 s finché il webhook non attiva Premium (max 3 minuti)
  function startPolling() {
    setWaiting(true);
    const started = Date.now();
    if (poll.current) clearInterval(poll.current);
    poll.current = setInterval(async () => {
      const u = await refreshCloud();
      if (u?.entitlements.premium || Date.now() - started > 180_000) {
        clearInterval(poll.current!);
        setWaiting(false);
        if (u?.entitlements.premium) toast("Benvenuto in Focus Premium! 🎉");
      }
    }, 4000);
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(_e(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const sub = cloudUser?.subscription;
  const viaRole = cloudUser && (cloudUser.role === "friends" || cloudUser.role === "founder");

  return (
    <div className="anim-fade-up">
      {/* Hero */}
      <div className="relative mb-8 overflow-hidden rounded-3xl border border-line bg-surface p-10 shadow-card">
        <div className="anim-breathe pointer-events-none absolute -top-32 -right-20 size-[460px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,#8b5cf6_26%,transparent),transparent_65%)]" />
        <div className="anim-breathe pointer-events-none absolute -bottom-40 -left-24 size-[420px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,#6366f1_18%,transparent),transparent_65%)] [animation-delay:-3s]" />
        <div className="relative max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500/15 to-indigo-500/15 px-3 py-1 text-xs font-bold tracking-wide text-violet-600 uppercase dark:text-violet-300">
            <Gem size={13} /> Focus Premium
          </div>
          <h1 className="text-[40px] leading-[1.05] font-semibold tracking-[-0.035em]">
            Studia meno a caso.
            <br />
            <span className="bg-gradient-to-r from-violet-500 to-indigo-500 bg-clip-text text-transparent">Pianifica, migliora, ripeti.</span>
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed text-fg-2">
            Tutto quello che ami di Focus, più un pianificatore che organizza la settimana per te, un coach per le verifiche e un'analisi che ti dice come migliorare.
          </p>
          <div className="mt-6 flex items-end gap-2">
            <span className="text-[44px] leading-none font-semibold tracking-tight tabular">4,99 €</span>
            <span className="mb-1.5 text-muted">/ mese · disdici quando vuoi</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-5">
        {/* Stato account / abbonamento */}
        <Card className="col-span-12 p-6 xl:col-span-5">
          {!cloudToken || !cloudUser ? (
            <>
              <div className="mb-1 font-semibold">Collega il tuo account Focus</div>
              <p className="mb-5 text-sm text-muted">Serve un account online per abbonarti e per riconoscere il tuo ruolo.</p>
              <AccountForm />
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <Avatar name={cloudUser.displayName} color={user.avatarColor} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-semibold">
                    {cloudUser.displayName} <RoleBadge role={cloudUser.role} size="md" />
                  </div>
                  <div className="text-sm text-muted">@{cloudUser.username} · account online</div>
                </div>
              </div>

              {viaRole ? (
                <div className="rounded-2xl border border-line bg-surface-2/50 p-4 text-sm">
                  {cloudUser.role === "founder"
                    ? "Sei il Founder: hai accesso gratuito e permanente a tutto, più il pannello di amministrazione."
                    : "Fai parte dei Friends: il Founder ti ha regalato l'accesso a tutte le funzioni Premium. 💙"}
                </div>
              ) : sub && sub.active ? (
                <div className="space-y-3">
                  <div className={cx("rounded-2xl border p-4 text-sm", sub.status === "past_due" ? "border-warn/40 bg-warn/10" : "border-line bg-surface-2/50")}>
                    {sub.status === "past_due" ? (
                      <b className="text-warn">Pagamento non riuscito. </b>
                    ) : (
                      <b>Abbonamento attivo. </b>
                    )}
                    {sub.status === "past_due"
                      ? "Aggiorna il metodo di pagamento per non perdere Premium."
                      : sub.cancelAtPeriodEnd
                        ? `Disdetto: resta attivo fino al ${sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString("it-IT") : "termine del periodo"}.`
                        : `Si rinnova il ${sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString("it-IT") : "prossimo mese"} a 4,99 €.`}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button icon={<CreditCard size={16} />} disabled={busy} onClick={() => run(async () => { await openUrl((await cloud.portal(cloudToken)).url); startPolling(); })}>
                      Gestisci pagamento
                    </Button>
                    {sub.cancelAtPeriodEnd ? (
                      <Button variant="soft" disabled={busy} onClick={() => run(async () => { await cloud.resume(cloudToken); await refreshCloud(); toast("Abbonamento riattivato"); })}>
                        Riattiva rinnovo
                      </Button>
                    ) : (
                      <Button variant="danger" disabled={busy} onClick={() => run(async () => { await cloud.cancel(cloudToken); await refreshCloud(); toast("Rinnovo disattivato: Premium resta fino a fine periodo"); })}>
                        Disdici
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    icon={<Sparkles size={17} />}
                    disabled={busy || waiting || health?.billing === false}
                    onClick={() => run(async () => { await openUrl((await cloud.checkout(cloudToken)).url); startPolling(); })}
                  >
                    {waiting ? "In attesa del pagamento…" : "Passa a Premium · 4,99 €/mese"}
                  </Button>
                  {health?.billing === false && <p className="text-xs text-warn">I pagamenti non sono ancora configurati sul server.</p>}
                  {health?.testMode && health.billing && (
                    <p className="text-xs text-muted">Modalità test: usa la carta 4242 4242 4242 4242, una data futura e un CVC qualsiasi. Nessun addebito reale.</p>
                  )}
                  <p className="text-xs text-muted">Il pagamento avviene su Stripe nel browser. Focus non vede mai i dati della tua carta.</p>
                </div>
              )}

              <div className="flex gap-2 border-t border-line pt-4">
                <Button size="sm" variant="ghost" icon={<RefreshCw size={14} />} onClick={() => refreshCloud().then(() => toast("Stato aggiornato"))}>
                  Aggiorna stato
                </Button>
                <Button size="sm" variant="ghost" icon={<LogOut size={14} />} onClick={disconnectCloud}>
                  Scollega account
                </Button>
              </div>
            </div>
          )}
        </Card>

        {/* Confronto */}
        <Card className="col-span-12 overflow-hidden xl:col-span-7">
          <div className="grid grid-cols-[1fr_88px_88px] items-center border-b border-line px-6 py-4 text-sm">
            <span className="font-semibold">Confronto</span>
            <span className="text-center font-semibold text-muted">Free</span>
            <span className="text-center font-semibold text-violet-600 dark:text-violet-300">Premium</span>
          </div>
          {COMPARE.map((r, i) => (
            <div key={r.label} className={cx("grid grid-cols-[1fr_88px_88px] items-center px-6 py-2.5 text-sm", i % 2 === 1 && "bg-surface-2/40")}>
              <span className="text-fg-2">{r.label}</span>
              <span className="text-center"><Cell v={r.free} /></span>
              <span className="text-center"><Cell v={r.premium} /></span>
            </div>
          ))}
          {isPremium && <div className="border-t border-line px-6 py-3 text-center text-sm font-medium text-accent">Hai già tutto sbloccato ✨</div>}
        </Card>

        {/* Funzioni */}
        <div className="stagger col-span-12 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} className="p-6 transition-transform hover:-translate-y-0.5">
              <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/15 to-indigo-500/15 text-violet-600 dark:text-violet-300">{f.icon}</div>
              <div className="font-semibold">{f.title}</div>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.text}</p>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
