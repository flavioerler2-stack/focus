import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { uid, type Energy, type Priority, type Task } from "../lib/api";
import { breakDown } from "../lib/engine";
import { SUBJECTS } from "../lib/subjects";
import { useApp } from "../store";
import { Button, IconButton, Input, Label, Modal, Segmented, Select, Textarea } from "./ui";

export function TaskEditor({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { saveTask, deleteTask, tasks, toast } = useApp();
  const [t, setT] = useState<Task | null>(task);
  const [newStep, setNewStep] = useState("");

  useEffect(() => setT(task), [task]);
  if (!t) return null;

  const set = <K extends keyof Task>(k: K, v: Task[K]) => setT({ ...t, [k]: v });
  const projects = Array.from(new Set(tasks.map((x) => x.project).filter(Boolean)));

  async function save() {
    if (!t) return;
    if (!t.title.trim()) return toast("Dai un titolo all'attività.", "error");
    const saved = await saveTask(t);
    if (saved) {
      toast(t.id ? "Attività aggiornata" : "Attività creata");
      onClose();
    }
  }

  return (
    <Modal open={!!task} onClose={onClose} title={t.id ? "Modifica attività" : "Nuova attività"} width="max-w-2xl">
      <div className="space-y-4">
        <div>
          <Label>Titolo</Label>
          <Input autoFocus value={t.title} placeholder="Es. Studiare il capitolo 5 di storia" onChange={(e) => set("title", e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>Materia</Label>
            <Select value={t.subject} onChange={(e) => set("subject", e.target.value)}>
              <option value="">Nessuna</option>
              {SUBJECTS.map((s) => (
                <option key={s.name}>{s.name}</option>
              ))}
              {t.subject && !SUBJECTS.some((s) => s.name === t.subject) && <option>{t.subject}</option>}
            </Select>
          </div>
          <div>
            <Label>Progetto</Label>
            <Input list="projects" value={t.project} placeholder="Es. Ricerca di scienze" onChange={(e) => set("project", e.target.value)} />
            <datalist id="projects">
              {projects.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
          <div>
            <Label>Priorità</Label>
            <Segmented<Priority>
              className="w-full"
              value={t.priority}
              onChange={(v) => set("priority", v)}
              options={[
                { value: 1, label: "Alta" },
                { value: 2, label: "Media" },
                { value: 3, label: "Bassa" },
              ]}
            />
          </div>
          <div>
            <Label>Scadenza</Label>
            <Input type="date" value={t.dueDate ?? ""} onChange={(e) => set("dueDate", e.target.value || null)} />
          </div>
          <div>
            <Label hint={`${t.estimateMin} min`}>Durata stimata</Label>
            <input
              type="range"
              min={5}
              max={240}
              step={5}
              value={t.estimateMin}
              onChange={(e) => set("estimateMin", Number(e.target.value))}
              className="mt-2 w-full accent-[var(--accent)]"
            />
          </div>
          <div>
            <Label>Energia richiesta</Label>
            <Segmented<Energy>
              className="w-full"
              value={t.energy}
              onChange={(v) => set("energy", v)}
              options={[
                { value: "bassa", label: "Bassa" },
                { value: "media", label: "Media" },
                { value: "alta", label: "Alta" },
              ]}
            />
          </div>
        </div>
        <div>
          <Label>Note</Label>
          <Textarea rows={2} value={t.notes} placeholder="Dettagli, pagine, link…" onChange={(e) => set("notes", e.target.value)} />
        </div>

        <div>
          <Label
            hint={
              <button type="button" className="inline-flex items-center gap-1 font-medium text-accent hover:underline" onClick={() => set("steps", breakDown(t))}>
                <Sparkles size={13} /> Scomponi in passi
              </button>
            }
          >
            Passi
          </Label>
          <div className="space-y-1.5">
            {t.steps.map((s, i) => (
              <div key={s.id} className="group flex items-center gap-2 rounded-xl border border-line bg-surface-2/40 px-3 py-1.5">
                <input
                  type="checkbox"
                  checked={s.done}
                  className="size-4 accent-[var(--accent)]"
                  onChange={() => set("steps", t.steps.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
                />
                <input
                  className="flex-1 bg-transparent text-sm outline-none"
                  value={s.title}
                  onChange={(e) => set("steps", t.steps.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                />
                <span className="text-xs text-muted tabular">{s.minutes} min</span>
                <IconButton label="Rimuovi passo" className="md:opacity-0 md:group-hover:opacity-100" onClick={() => set("steps", t.steps.filter((_, j) => j !== i))}>
                  <Trash2 size={14} />
                </IconButton>
              </div>
            ))}
            <div className="flex gap-2">
              <Input
                value={newStep}
                placeholder="Aggiungi un passo…"
                onChange={(e) => setNewStep(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newStep.trim()) {
                    set("steps", [...t.steps, { id: uid(), title: newStep.trim(), minutes: 10, done: false }]);
                    setNewStep("");
                  }
                }}
              />
              <Button
                icon={<Plus size={16} />}
                onClick={() => {
                  if (!newStep.trim()) return;
                  set("steps", [...t.steps, { id: uid(), title: newStep.trim(), minutes: 10, done: false }]);
                  setNewStep("");
                }}
              >
                Aggiungi
              </Button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {t.id ? (
            <Button
              variant="danger"
              icon={<Trash2 size={16} />}
              onClick={async () => {
                await deleteTask(t.id!);
                toast("Attività eliminata");
                onClose();
              }}
            >
              Elimina
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Annulla
            </Button>
            <Button variant="primary" onClick={save}>
              Salva
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
