import { Cloud, Eye, EyeOff, Link2, Lock, WifiOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, errorText, type Profile } from "../lib/api";
import { cloud, CloudError, type CloudUser } from "../lib/cloud";
import { parseSettings } from "../lib/settings";
import { AVATAR_COLORS } from "../lib/subjects";
import { Button, cx, Input, Label } from "../components/ui";

type View = "login" | "register" | "link";
const LAST_USER = "focus-last-user";

/** Collega l'account online al profilo di questo dispositivo (salva l'accesso nelle preferenze). */
async function saveCloudToken(token: string | null) {
  const st = parseSettings(await api.getSettings());
  if (token) st.cloudToken = token;
  await api.saveSettings(JSON.stringify(st));
}

/**
 * Accesso con l'account online di Focus. Su ogni dispositivo c'è un profilo con lo stesso nome
 * utente e la stessa password, che tiene i dati anche senza internet; la sincronizzazione
 * automatica li allinea con il cloud.
 */
export function Auth({ onAuth }: { onAuth: (p: Profile) => void }) {
  const [view, setView] = useState<View>("login");
  const [username, setUsername] = useState(() => localStorage.getItem(LAST_USER) ?? "");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [oldPassword, setOldPassword] = useState("");
  const [color, setColor] = useState("indigo");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ token: string; user: CloudUser } | null>(null);

  function goto(v: View) {
    setView(v);
    setError("");
    setInfo("");
    setPassword2("");
  }

  /** Apre (o crea) il profilo di questo dispositivo con le stesse credenziali dell'account online. */
  async function openLocal(token: string | null, cu: CloudUser | null) {
    const name = cu?.username ?? username.trim();
    let profile: Profile | null = null;
    try {
      profile = await api.login(name, password);
    } catch {
      const exists = (await api.listProfiles()).some((p) => p.username.toLowerCase() === name.toLowerCase());
      if (exists) {
        // C'è già un profilo con questo nome ma con un'altra password: si collega una volta sola.
        if (!token || !cu) throw new Error("Password non corretta.");
        setPending({ token, user: cu });
        setUsername(name);
        goto("link");
        return;
      }
      if (!cu) throw new Error("Nessun profilo su questo dispositivo: serve internet per il primo accesso.");
      profile = await api.register(name, cu.displayName, password, color);
    }
    if (token) await saveCloudToken(token);
    localStorage.setItem(LAST_USER, name);
    onAuth(profile);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      if (view === "register") {
        if (password !== password2) throw new Error("Le due password non coincidono.");
        const r = await cloud.register(username.trim(), displayName.trim(), password);
        await openLocal(r.token, r.user);
      } else if (view === "login") {
        try {
          const r = await cloud.login(username.trim(), password);
          await openLocal(r.token, r.user);
        } catch (err) {
          // Senza internet si entra lo stesso con il profilo di questo dispositivo.
          if (err instanceof CloudError && err.status === 0) {
            setInfo("Sei offline: entri con i dati salvati qui. Si sincronizza quando torna internet.");
            await openLocal(null, null);
          } else throw err;
        }
      } else if (view === "link" && pending) {
        await api.login(pending.user.username, oldPassword);
        await api.changePassword(oldPassword, password);
        await saveCloudToken(pending.token);
        localStorage.setItem(LAST_USER, pending.user.username);
        onAuth((await api.currentUser())!);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const pw = (value: string, set: (v: string) => void, auto: string, focus = false) => (
    <div className="relative">
      <Input autoFocus={focus} type={show ? "text" : "password"} value={value} onChange={(e) => set(e.target.value)} autoComplete={auto} className="pr-10" />
      <button type="button" className="absolute top-1/2 right-3 -translate-y-1/2 text-muted hover:text-fg" onClick={() => setShow(!show)} aria-label="Mostra password">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );

  return (
    <div className="relative flex h-full items-center justify-center overflow-y-auto px-4 py-8">
      <div className="anim-breathe pointer-events-none absolute -top-40 -left-32 size-[520px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--accent)_22%,transparent),transparent_65%)]" />
      <div className="anim-breathe pointer-events-none absolute -right-40 -bottom-48 size-[600px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,#ec4899_14%,transparent),transparent_65%)] [animation-delay:-3s]" />

      <div className="anim-fade-up relative w-full max-w-[420px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7c6cff] to-[#4338ca] shadow-[0_12px_32px_-10px_#5b4ff0]">
            <div className="size-5 rounded-full border-[3.5px] border-white" />
          </div>
          <h1 className="text-[30px] font-semibold tracking-[-0.03em]">
            {view === "register" ? "Crea il tuo account" : view === "link" ? "Collega questo dispositivo" : "Bentornato"}
          </h1>
          <p className="mt-1.5 text-[15px] text-muted">
            {view === "link"
              ? `Su questo dispositivo c'è già il profilo @${pending?.user.username} con un'altra password. Inseriscila una volta per collegarlo al tuo account.`
              : "Un account per tutti i tuoi dispositivi: PC e telefono restano sincronizzati."}
          </p>
        </div>

        {view !== "link" && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1">
            {(["login", "register"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => goto(v)}
                className={cx("rounded-lg py-2 text-sm font-medium transition", view === v ? "bg-accent-soft text-accent" : "text-muted hover:text-fg")}
              >
                {v === "login" ? "Accedi" : "Crea account"}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-card">
          {view === "link" ? (
            <div>
              <Label>Vecchia password di questo dispositivo</Label>
              {pw(oldPassword, setOldPassword, "current-password", true)}
              <p className="mt-2 text-xs text-muted">Dopo il collegamento userai solo la password del tuo account online.</p>
            </div>
          ) : (
            <>
              <div>
                <Label>Nome utente</Label>
                <Input
                  autoFocus={!username}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="es. giulia.r"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>
              {view === "register" && (
                <>
                  <div>
                    <Label hint="facoltativo">Come vuoi essere chiamato?</Label>
                    <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="es. Giulia" />
                  </div>
                  <div>
                    <Label>Colore</Label>
                    <div className="flex gap-2">
                      {Object.entries(AVATAR_COLORS).map(([k, bg]) => (
                        <button
                          type="button"
                          key={k}
                          aria-label={k}
                          onClick={() => setColor(k)}
                          className={cx("size-8 rounded-full transition-all", color === k ? "scale-110 ring-2 ring-accent ring-offset-2 ring-offset-surface" : "hover:scale-105")}
                          style={{ background: bg }}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}
              <div>
                <Label hint={view === "register" ? "almeno 8 caratteri" : undefined}>Password</Label>
                {pw(password, setPassword, view === "register" ? "new-password" : "current-password", Boolean(username) && view === "login")}
              </div>
              {view === "register" && (
                <div>
                  <Label>Ripeti la password</Label>
                  <Input type={show ? "text" : "password"} value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
                </div>
              )}
            </>
          )}
          {info && (
            <div className="anim-fade-in flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm text-fg-2">
              <WifiOff size={15} className="mt-0.5 shrink-0" /> {info}
            </div>
          )}
          {error && <div className="anim-fade-in rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={busy}
            icon={view === "login" ? <Lock size={16} /> : view === "link" ? <Link2 size={16} /> : <Cloud size={16} />}
          >
            {busy ? "Un momento…" : view === "register" ? "Crea account" : view === "link" ? "Collega" : "Accedi"}
          </Button>
          {view === "link" && (
            <button type="button" onClick={() => goto("login")} className="mx-auto block text-sm text-muted hover:text-fg">
              Annulla
            </button>
          )}
        </form>
        <p className="mt-6 text-center text-xs text-muted">🔒 Password protette · la prima connessione può richiedere fino a un minuto</p>
      </div>
    </div>
  );
}
