import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, UserPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorText, type Profile } from "../lib/api";
import { AVATAR_COLORS } from "../lib/subjects";
import { Avatar, Button, cx, Input, Label } from "../components/ui";

type View = "pick" | "login" | "register";

export function Auth({ onAuth }: { onAuth: (p: Profile) => void }) {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [view, setView] = useState<View>("pick");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [color, setColor] = useState("indigo");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Profile | null>(null);

  useEffect(() => {
    api
      .listProfiles()
      .then((p) => {
        setProfiles(p);
        if (p.length === 0) setView("register");
      })
      .catch((e) => setError(errorText(e)));
  }, []);

  function goto(v: View, p: Profile | null = null) {
    setView(v);
    setSelected(p);
    setUsername(p?.username ?? "");
    setPassword("");
    setPassword2("");
    setError("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (view === "register" && password !== password2) return setError("Le due password non coincidono.");
    setBusy(true);
    try {
      const p =
        view === "register"
          ? await api.register(username, displayName, password, color)
          : await api.login(username, password);
      onAuth(p);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden">
      {/* sfondo */}
      <div className="anim-breathe pointer-events-none absolute -top-40 -left-32 size-[520px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--accent)_22%,transparent),transparent_65%)]" />
      <div className="anim-breathe pointer-events-none absolute -right-40 -bottom-48 size-[600px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,#ec4899_14%,transparent),transparent_65%)] [animation-delay:-3s]" />

      <div className="anim-fade-up relative w-[420px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7c6cff] to-[#4338ca] shadow-[0_12px_32px_-10px_#5b4ff0]">
            <div className="size-5 rounded-full border-[3.5px] border-white" />
          </div>
          <h1 className="text-[30px] font-semibold tracking-[-0.03em]">
            {view === "register" ? "Crea il tuo spazio" : view === "login" ? "Bentornato" : "Chi sta studiando?"}
          </h1>
          <p className="mt-1.5 text-[15px] text-muted">
            {view === "register"
              ? "Il tuo account resta solo su questo dispositivo."
              : view === "login"
                ? "Inserisci la password per continuare."
                : "Scegli il tuo profilo per continuare."}
          </p>
        </div>

        {view === "pick" && profiles && (
          <div className="stagger space-y-2">
            {profiles.map((p) => (
              <button
                key={p.id}
                onClick={() => goto("login", p)}
                className="group flex w-full items-center gap-3.5 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left shadow-card transition-all hover:-translate-y-0.5 hover:border-accent/40"
              >
                <Avatar name={p.displayName} color={p.avatarColor} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.displayName}</div>
                  <div className="text-sm text-muted">@{p.username}</div>
                </div>
                <ArrowRight size={18} className="text-muted transition-transform group-hover:translate-x-1 group-hover:text-accent" />
              </button>
            ))}
            <button
              onClick={() => goto("register")}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line px-4 py-3.5 text-sm font-medium text-muted transition hover:border-accent/50 hover:text-accent"
            >
              <UserPlus size={17} /> Aggiungi un profilo
            </button>
          </div>
        )}

        {view !== "pick" && (
          <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-card">
            {view === "login" && selected ? (
              <div className="flex items-center gap-3 rounded-xl bg-surface-2/70 p-3">
                <Avatar name={selected.displayName} color={selected.avatarColor} size={36} />
                <div>
                  <div className="text-sm font-semibold">{selected.displayName}</div>
                  <div className="text-xs text-muted">@{selected.username}</div>
                </div>
              </div>
            ) : (
              <div>
                <Label>Nome utente</Label>
                <Input autoFocus value={username} onChange={(e) => setUsername(e.target.value)} placeholder="es. giulia.r" autoComplete="username" />
              </div>
            )}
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
              <Label hint={view === "register" ? "almeno 6 caratteri" : undefined}>Password</Label>
              <div className="relative">
                <Input
                  autoFocus={view === "login"}
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={view === "register" ? "new-password" : "current-password"}
                  className="pr-10"
                />
                <button type="button" className="absolute top-1/2 right-3 -translate-y-1/2 text-muted hover:text-fg" onClick={() => setShow(!show)} aria-label="Mostra password">
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            {view === "register" && (
              <div>
                <Label>Ripeti la password</Label>
                <Input type={show ? "text" : "password"} value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
              </div>
            )}
            {error && <div className="anim-fade-in rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>}
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy} icon={view === "login" ? <Lock size={16} /> : undefined}>
              {busy ? "Un momento…" : view === "register" ? "Crea account" : "Accedi"}
            </Button>
            {profiles && profiles.length > 0 && (
              <button type="button" onClick={() => goto("pick")} className="mx-auto flex items-center gap-1.5 text-sm text-muted hover:text-fg">
                <ArrowLeft size={14} /> Tutti i profili
              </button>
            )}
          </form>
        )}
        <p className="mt-6 text-center text-xs text-muted">🔒 Password protette (hash) · dati salvati su questo dispositivo</p>
      </div>
    </div>
  );
}
