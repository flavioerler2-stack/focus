import { CloudDownload, CloudUpload, Gem, Plus, Trash2, Workflow } from "lucide-react";
import { useState, type ReactNode } from "react";
import { api, errorText, uid, type Snapshot } from "../lib/api";
import { cloud } from "../lib/cloud";
import { relativeTime } from "../lib/dates";
import { ACCENTS, type Accent } from "../lib/settings";
import { SUBJECTS } from "../lib/subjects";
import { useApp } from "../store";
import { AccountForm } from "../pages/Premium";
import { PremiumPill, RoleBadge } from "./premium";
import { Button, Card, cx, Input, Select, Toggle } from "./ui";

const WEEKDAYS = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];

function Box({ icon, title, text, pill, children }: { icon: ReactNode; title: string; text: string; pill?: boolean; children: ReactNode }) {
  return (
    <Card className="grid grid-cols-12 gap-6 p-6">
      <div className="col-span-12 lg:col-span-4">
        <div className="flex items-center gap-2 font-semibold">
          <span className="text-accent">{icon}</span>
          {title}
          {pill && <PremiumPill />}
        </div>
        <p className="mt-1 text-sm text-muted">{text}</p>
      </div>
      <div className="col-span-12 space-y-4 lg:col-span-8">{children}</div>
    </Card>
  );
}

function Locked() {
  const { go } = useApp();
  return (
    <div className="flex items-center justify-between rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
      Disponibile con Focus Premium.
      <Button size="sm" variant="soft" onClick={() => go("premium")}>
        Scopri Premium
      </Button>
    </div>
  );
}

export function AccountSection() {
  const { cloudUser, go, disconnectCloud } = useApp();
  return (
    <Box icon={<Gem size={17} />} title="Account Focus" text="Account online per abbonamento, ruolo e sincronizzazione.">
      {cloudUser ? (
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold">
              @{cloudUser.username} <RoleBadge role={cloudUser.role} size="md" />
            </div>
            <div className="text-xs text-muted">Collegato a questo profilo</div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => go("premium")}>
              Il tuo piano
            </Button>
            <Button size="sm" variant="ghost" onClick={disconnectCloud}>
              Scollega
            </Button>
          </div>
        </div>
      ) : (
        <div className="max-w-sm">
          <AccountForm />
        </div>
      )}
    </Box>
  );
}

export function AccentSection() {
  const { settings, updateSettings, isPremium } = useApp();
  return (
    <Box icon={<Gem size={17} />} title="Colore d'accento" text="Personalizza il colore principale dell'app." pill>
      <div className="flex flex-wrap gap-3">
        {(Object.keys(ACCENTS) as Accent[]).map((k) => {
          const a = ACCENTS[k];
          const locked = !isPremium && k !== "indigo";
          const active = (isPremium ? settings.accent : "indigo") === k;
          return (
            <button
              key={k}
              disabled={locked}
              title={locked ? "Premium" : a.name}
              onClick={() => updateSettings({ accent: k })}
              className={cx("flex flex-col items-center gap-1.5 text-xs", locked && "opacity-40")}
            >
              <span
                className={cx("size-9 rounded-full transition-all", active ? "scale-110 ring-2 ring-offset-2 ring-offset-surface" : "hover:scale-105")}
                style={{ background: `linear-gradient(135deg, ${a.light}, ${a.dark})`, ["--tw-ring-color" as string]: a.light }}
              />
              <span className={active ? "font-semibold" : "text-muted"}>{a.name}</span>
            </button>
          );
        })}
      </div>
    </Box>
  );
}

export function AutomationSection() {
  const { settings, updateSettings, isPremium } = useApp();
  const [title, setTitle] = useState("");
  const [weekday, setWeekday] = useState(1);
  const [subject, setSubject] = useState("");

  return (
    <Box icon={<Workflow size={17} />} title="Automazioni" text="Lascia che Focus faccia le cose ripetitive per te." pill>
      {!isPremium ? (
        <Locked />
      ) : (
        <>
          <Row title="Sposta le attività scadute a oggi" text="Ogni mattina, all'apertura dell'app">
            <Toggle checked={settings.autoReschedule} onChange={(v) => updateSettings({ autoReschedule: v })} />
          </Row>
          <Row title="Completa il passo a fine pomodoro" text="E passa automaticamente al successivo">
            <Toggle checked={settings.autoStep} onChange={(v) => updateSettings({ autoStep: v })} />
          </Row>
          <Row title="Riepilogo serale" text="Una notifica con i progressi della giornata">
            <div className="flex items-center gap-3">
              {settings.eveningSummary && (
                <Select className="h-8 w-24 text-xs" value={settings.summaryHour} onChange={(e) => updateSettings({ summaryHour: Number(e.target.value) })}>
                  {[18, 19, 20, 21, 22, 23].map((h) => (
                    <option key={h} value={h}>alle {h}</option>
                  ))}
                </Select>
              )}
              <Toggle checked={settings.eveningSummary} onChange={(v) => updateSettings({ eveningSummary: v })} />
            </div>
          </Row>
          <div className="border-t border-line pt-4">
            <div className="mb-2 text-sm font-medium">Attività ricorrenti</div>
            <div className="space-y-1.5">
              {settings.recurring.map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm">
                  <span className="flex-1">{r.title}</span>
                  <span className="text-xs text-muted">ogni {WEEKDAYS[r.weekday].toLowerCase()}</span>
                  <button aria-label="Rimuovi" className="text-muted hover:text-danger" onClick={() => updateSettings({ recurring: settings.recurring.filter((x) => x.id !== r.id) })}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Es. Ripasso vocaboli di inglese" />
              <Select className="w-36" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                  <option key={d} value={d}>{WEEKDAYS[d]}</option>
                ))}
              </Select>
              <Select className="w-36" value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value="">Materia</option>
                {SUBJECTS.map((s) => (
                  <option key={s.name}>{s.name}</option>
                ))}
              </Select>
              <Button
                icon={<Plus size={16} />}
                disabled={!title.trim()}
                onClick={() => {
                  updateSettings({ recurring: [...settings.recurring, { id: uid(), title: title.trim(), subject, weekday, estimateMin: 30, lastCreated: null }] });
                  setTitle("");
                }}
              >
                Aggiungi
              </Button>
            </div>
          </div>
        </>
      )}
    </Box>
  );
}

export function SyncSection() {
  const { settings, updateSettings, isPremium, cloudToken, reloadAll, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  async function upload() {
    setBusy(true);
    try {
      const snap = await api.exportAll();
      const r = await cloud.push(cloudToken!, snap);
      await updateSettings({ lastSync: r.updatedAt });
      toast(`Backup salvato nel cloud: ${snap.tasks.length} attività, ${snap.sessions.length} sessioni`);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setBusy(true);
    setConfirm(false);
    try {
      const r = await cloud.pull(cloudToken!);
      if (!r.data) return toast("Nessun backup nel cloud.", "error");
      await api.importAll(r.data as Snapshot);
      await reloadAll();
      toast("Dati ripristinati dal cloud");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box icon={<CloudUpload size={17} />} title="Sincronizzazione cloud" text="Salva i tuoi dati online e ritrovali su un altro PC." pill>
      {!isPremium ? (
        <Locked />
      ) : (
        <>
          <div className="text-sm text-muted">{settings.lastSync ? `Ultimo backup: ${relativeTime(settings.lastSync)}` : "Nessun backup ancora."}</div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<CloudUpload size={16} />} disabled={busy} onClick={upload}>
              Salva nel cloud
            </Button>
            {!confirm ? (
              <Button icon={<CloudDownload size={16} />} disabled={busy} onClick={() => setConfirm(true)}>
                Ripristina dal cloud…
              </Button>
            ) : (
              <>
                <Button variant="danger" disabled={busy} onClick={download}>
                  Sostituisci i dati di questo dispositivo
                </Button>
                <Button variant="ghost" onClick={() => setConfirm(false)}>
                  Annulla
                </Button>
              </>
            )}
          </div>
          {confirm && <p className="text-xs text-warn">Il ripristino sostituisce attività, pensieri e sessioni di questo profilo con quelli del backup.</p>}
        </>
      )}
    </Box>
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
