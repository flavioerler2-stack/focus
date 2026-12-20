import { ListChecks, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { newTask, type Task } from "../lib/api";
import { daysUntil } from "../lib/dates";
import { useApp } from "../store";
import { TaskEditor } from "../components/TaskEditor";
import { TaskRow } from "../components/TaskRow";
import { Button, Card, Empty, Input, PageHeader, Segmented, Select } from "../components/ui";

type Filter = "todo" | "done" | "all";
type Group = "due" | "subject" | "project" | "priority";

function groupKey(t: Task, g: Group): string {
  if (g === "subject") return t.subject || "Senza materia";
  if (g === "project") return t.project || "Senza progetto";
  if (g === "priority") return ["", "Priorità alta", "Priorità media", "Priorità bassa"][t.priority];
  const d = daysUntil(t.dueDate);
  if (d === null) return "Senza scadenza";
  if (d < 0) return "Scadute";
  if (d === 0) return "Oggi";
  if (d === 1) return "Domani";
  if (d < 7) return "Questa settimana";
  return "Più avanti";
}

const DUE_ORDER = ["Scadute", "Oggi", "Domani", "Questa settimana", "Più avanti", "Senza scadenza"];

export function Tasks() {
  const { tasks } = useApp();
  const [filter, setFilter] = useState<Filter>("todo");
  const [group, setGroup] = useState<Group>("due");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Task | null>(null);

  const groups = useMemo(() => {
    const list = tasks
      .filter((t) => (filter === "all" ? true : filter === "done" ? t.status === "done" : t.status !== "done"))
      .filter((t) => !q || `${t.title} ${t.subject} ${t.project} ${t.notes}`.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.priority - b.priority);
    const map = new Map<string, Task[]>();
    for (const t of list) {
      const k = groupKey(t, group);
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    const entries = [...map.entries()];
    if (group === "due") entries.sort((a, b) => DUE_ORDER.indexOf(a[0]) - DUE_ORDER.indexOf(b[0]));
    else entries.sort((a, b) => a[0].localeCompare(b[0]));
    return entries;
  }, [tasks, filter, group, q]);

  return (
    <div className="anim-fade-up">
      <PageHeader
        title="Attività"
        subtitle="Tutto quello che devi fare, in ordine."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing(newTask())}>
            Nuova attività
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: "todo", label: "Da fare" },
            { value: "done", label: "Fatte" },
            { value: "all", label: "Tutte" },
          ]}
        />
        <Select value={group} onChange={(e) => setGroup(e.target.value as Group)} className="w-auto">
          <option value="due">Raggruppa per scadenza</option>
          <option value="subject">Raggruppa per materia</option>
          <option value="project">Raggruppa per progetto</option>
          <option value="priority">Raggruppa per priorità</option>
        </Select>
        <div className="relative ml-auto w-72">
          <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca…" className="pl-9" />
        </div>
      </div>

      {groups.length === 0 ? (
        <Card>
          <Empty
            icon={<ListChecks size={20} />}
            title={q ? "Nessun risultato" : filter === "done" ? "Ancora niente di completato" : "Nessuna attività"}
            text={q ? "Prova con un'altra parola." : "Crea un'attività o usa il Brain Dump per scaricare i pensieri."}
          />
        </Card>
      ) : (
        <div className="stagger space-y-5">
          {groups.map(([name, list]) => (
            <Card key={name} className="p-3">
              <div className="flex items-center justify-between px-3 pt-1 pb-2">
                <h3 className="text-[13px] font-semibold text-fg-2">{name}</h3>
                <span className="text-xs text-muted tabular">{list.length}</span>
              </div>
              {list.map((t) => (
                <TaskRow key={t.id} task={t} onOpen={setEditing} />
              ))}
            </Card>
          ))}
        </div>
      )}
      <TaskEditor task={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
