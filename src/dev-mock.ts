/**
 * SOLO SVILUPPO: permette di aprire l'interfaccia in un normale browser (senza Tauri)
 * con dati finti, per esempio per provarla in formato telefono. Non finisce nelle build.
 */
const day = 86_400_000;
const today = new Date().toISOString().slice(0, 10);
let nextId = 10;
const tasks: Record<string, unknown>[] = [
  { id: 1, title: "Ripassare le equazioni di secondo grado", notes: "", subject: "Matematica", project: "", priority: 1, dueDate: today, estimateMin: 45, energy: "alta", steps: [], status: "todo", createdAt: Date.now() - day, completedAt: null },
  { id: 2, title: "Leggere il capitolo 4 di storia", notes: "", subject: "Storia", project: "", priority: 2, dueDate: today, estimateMin: 30, energy: "media", steps: [], status: "todo", createdAt: Date.now() - day, completedAt: null },
  { id: 3, title: "Esercizi di inglese", notes: "", subject: "Inglese", project: "", priority: 3, dueDate: null, estimateMin: 20, energy: "bassa", steps: [], status: "done", createdAt: Date.now() - 2 * day, completedAt: Date.now() - 3600_000 },
];
const sessions = [{ id: 1, taskId: 3, taskTitle: "Esercizi di inglese", minutes: 25, completed: true, startedAt: Date.now() - 7200_000, endedAt: Date.now() - 5700_000 }];
const user = { id: 1, username: "demo", displayName: "Demo", avatarColor: "#7c6cff", createdAt: Date.now() - 30 * day, lastLogin: Date.now() };

const handlers: Record<string, (a: Record<string, any>) => unknown> = {
  list_profiles: () => [user],
  current_user: () => user,
  login: () => user,
  logout: () => null,
  list_tasks: () => tasks,
  save_task: ({ task }) => {
    if (task.id == null) task.id = nextId++;
    const i = tasks.findIndex((t) => t.id === task.id);
    if (i >= 0) tasks[i] = task;
    else tasks.push(task);
    return task;
  },
  delete_task: ({ id }) => void tasks.splice(tasks.findIndex((t) => t.id === id), 1),
  list_dumps: () => [],
  add_dump: () => nextId++,
  list_sessions: () => sessions,
  add_session: () => nextId++,
  get_settings: () => null,
  save_settings: () => null,
};

(window as any).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
  transformCallback: (cb: unknown) => cb,
  invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
    const h = handlers[cmd];
    if (h) return h(args);
    if (cmd.startsWith("plugin:")) return null;
    console.warn("[dev-mock] comando non simulato:", cmd);
    return null;
  },
};

export {};
