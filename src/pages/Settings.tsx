import { Bell, Monitor, Moon, Palette, Sun, Timer, User } from "lucide-react";
import { useState, type ReactNode } from "react";
import { api, errorText } from "../lib/api";
import { ensureNotificationPermission, notify } from "../lib/notify";
import type { Theme } from "../lib/settings";
import { AVATAR_COLORS } from "../lib/subjects";
import { useApp } from "../store";
import { Avatar, Button, Card, cx, Input, Label, PageHeader, Toggle } from "../components/ui";
import { AccentSection, AccountSection, AutomationSection, SyncSection } from "../components/PremiumSettings";
import { AiSection } from "../components/AiSettings";

function Section({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children: ReactNode }) {
  return (
    <Card className="grid grid-cols-12 gap-6 p-6">
      <div className="col-span-12 lg:col-span-4">
        <div className="flex items-center gap-2 font-semibold">
          <span className="text-accent">{icon}</span>
          {title}
        </div>
        <p className="mt-1 text-sm text-muted">{text}</p>
      </div>
      <div className="col-span-12 space-y-5 lg:col-span-8">{children}</div>
    </Card>
  );
}

function Row({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6">
      <div>
        <div className="text-sm font-medium">{title}</div>
        {text && <div className="text-xs text-muted">{text}</div>}
      </div>
      {children}
    </div>
  );
}

function Stepper({ value, onChange, min, max, unit = "min" }: { value: number; onChange: (v: number) => void; min: number; max: number; unit?: string }) {
  return (
    <div className="flex items-center rounded-xl border border-line bg-surface-2/60">
      <button className="h-9 w-9 text-lg text-muted hover:text-fg" onClick={() => onChange(Math.max(min, value - 1))} aria-label="Diminuisci">
        −
      </button>
      <span className="w-16 text-center text-sm font-semibold tabular">
        {value} {unit}
      </span>
      <button className="h-9 w-9 text-lg text-muted hover:text-fg" onClick={() => onChange(Math.min(max, value + 1))} aria-label="Aumenta">
        +
      </button>
    </div>
  );
}

export function SettingsPage() {
  const { settings, updateSettings, user, setUser, toast } = useApp();
  const [name, setName] = useState(user.displayName);
  const [color, setColor] = useState(user.avatarColor);
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [delPw, setDelPw] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const themes: { value: Theme; label: string; icon: ReactNode }[] = [
    { value: "light", label: "Chiaro", icon: <Sun size={18} /> },
    { value: "dark", label: "Scuro", icon: <Moon size={18} /> },
    { value: "system", label: "Sistema", icon: <Monitor size={18} /> },
  ];

  return (
    <div className="anim-fade-up">
      <PageHeader title="Impostazioni" subtitle="Rendi Focus tuo." />
      <div className="stagger space-y-5">
        <Section icon={<Palette size={17} />} title="Aspetto" text="Tema chiaro, scuro o automatico come Windows.">
          <div className="grid grid-cols-3 gap-3">
            {themes.map((t) => (
              <button
                key={t.value}
                onClick={() => updateSettings({ theme: t.value })}
                className={cx(
                  "flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium transition-all",
                  settings.theme === t.value ? "border-accent bg-accent-soft text-accent" : "border-line hover:border-accent/40",
                )}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
        </Section>

        <AccountSection />
        <AccentSection />

        <Section icon={<Timer size={17} />} title="Sessioni di studio" text="Durate del Pomodoro, pause e obiettivo giornaliero.">
          <Row title="Concentrazione">
            <Stepper value={settings.focusMin} min={5} max={90} onChange={(v) => updateSettings({ focusMin: v })} />
          </Row>
          <Row title="Pausa breve">
            <Stepper value={settings.shortBreakMin} min={1} max={30} onChange={(v) => updateSettings({ shortBreakMin: v })} />
          </Row>
          <Row title="Pausa lunga">
            <Stepper value={settings.longBreakMin} min={5} max={60} onChange={(v) => updateSettings({ longBreakMin: v })} />
          </Row>
          <Row title="Pausa lunga ogni" text="numero di pomodori">
            <Stepper value={settings.longEvery} min={2} max={8} unit="" onChange={(v) => updateSettings({ longEvery: v })} />
          </Row>
          <Row title="Obiettivo giornaliero" text="pomodori al giorno">
            <Stepper value={settings.dailyGoal} min={1} max={20} unit="" onChange={(v) => updateSettings({ dailyGoal: v })} />
          </Row>
          <Row title="Tempo di default per l'assistente" text="usato nella dashboard">
            <Stepper value={settings.defaultMinutes} min={10} max={180} onChange={(v) => updateSettings({ defaultMinutes: v })} />
          </Row>
          <Row title="Avvia le pause in automatico">
            <Toggle checked={settings.autoStartBreaks} onChange={(v) => updateSettings({ autoStartBreaks: v })} />
          </Row>
          <Row title="Avvia la concentrazione dopo la pausa">
            <Toggle checked={settings.autoStartFocus} onChange={(v) => updateSettings({ autoStartFocus: v })} />
          </Row>
        </Section>

        <Section icon={<Bell size={17} />} title="Notifiche" text="Avvisi di Windows a fine Pomodoro e a fine pausa.">
          <Row title="Notifiche di Windows">
            <Toggle
              checked={settings.notifications}
              onChange={async (v) => {
                if (v && !(await ensureNotificationPermission())) toast("Permesso notifiche negato da Windows.", "error");
                updateSettings({ notifications: v });
              }}
            />
          </Row>
          <Row title="Suono">
            <Toggle checked={settings.sound} onChange={(v) => updateSettings({ sound: v })} />
          </Row>
          <Button
            icon={<Bell size={16} />}
            onClick={async () => {
              const ok = await notify("Focus", "Le notifiche funzionano! 🎯");
              toast(ok ? "Notifica di prova inviata" : "Impossibile inviare la notifica", ok ? "ok" : "error");
            }}
          >
            Invia notifica di prova
          </Button>
        </Section>

        <AutomationSection />
        <AiSection />
        <SyncSection />

        <Section icon={<User size={17} />} title="Profilo" text="Il tuo account locale su questo dispositivo.">
          <div className="flex items-center gap-4">
            <Avatar name={name || user.username} color={color} size={52} />
            <div className="flex-1">
              <Label>Nome visualizzato</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          </div>
          <div className="flex gap-2">
            {Object.entries(AVATAR_COLORS).map(([k, bg]) => (
              <button
                key={k}
                aria-label={k}
                onClick={() => setColor(k)}
                className={cx("size-8 rounded-full transition-all", color === k ? "scale-110 ring-2 ring-accent ring-offset-2 ring-offset-surface" : "hover:scale-105")}
                style={{ background: bg }}
              />
            ))}
          </div>
          <Button
            variant="primary"
            onClick={async () => {
              try {
                setUser(await api.updateProfile(name, color));
                toast("Profilo aggiornato");
              } catch (e) {
                toast(errorText(e), "error");
              }
            }}
          >
            Salva profilo
          </Button>

          <div className="border-t border-line pt-5">
            <div className="mb-3 text-sm font-semibold">Cambia password</div>
            <div className="grid grid-cols-2 gap-3">
              <Input type="password" placeholder="Password attuale" value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
              <Input type="password" placeholder="Nuova password (min. 6)" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            </div>
            <Button
              className="mt-3"
              disabled={!oldPw || !newPw}
              onClick={async () => {
                try {
                  await api.changePassword(oldPw, newPw);
                  setOldPw("");
                  setNewPw("");
                  toast("Password aggiornata");
                } catch (e) {
                  toast(errorText(e), "error");
                }
              }}
            >
              Aggiorna password
            </Button>
          </div>

          <div className="border-t border-line pt-5">
            <div className="text-sm font-semibold text-danger">Elimina account</div>
            <p className="mt-1 text-xs text-muted">Cancella questo profilo e tutti i suoi dati da questo dispositivo. Non si può annullare.</p>
            {!confirmDelete ? (
              <Button variant="danger" className="mt-3" onClick={() => setConfirmDelete(true)}>
                Elimina account…
              </Button>
            ) : (
              <div className="mt-3 flex gap-2">
                <Input type="password" placeholder="Conferma con la password" value={delPw} onChange={(e) => setDelPw(e.target.value)} />
                <Button
                  variant="danger"
                  onClick={async () => {
                    try {
                      await api.deleteAccount(delPw);
                      setUser(null);
                    } catch (e) {
                      toast(errorText(e), "error");
                    }
                  }}
                >
                  Elimina definitivamente
                </Button>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                  Annulla
                </Button>
              </div>
            )}
          </div>
        </Section>
        <p className="pb-4 text-center text-xs text-muted">Focus 1.0 · tutti i dati restano sul tuo dispositivo</p>
      </div>
    </div>
  );
}
