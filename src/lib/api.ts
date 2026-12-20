import { invoke } from "@tauri-apps/api/core";

export type Priority = 1 | 2 | 3; // 1 = alta, 2 = media, 3 = bassa
export type Energy = "bassa" | "media" | "alta";
export type Status = "todo" | "done";

export interface Step {
  id: string;
  title: string;
  minutes: number;
  done: boolean;
}

export interface Profile {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  createdAt: number;
  lastLogin: number | null;
}

export interface Task {
  id: number | null;
  title: string;
  notes: string;
  subject: string;
  project: string;
  priority: Priority;
  dueDate: string | null; // YYYY-MM-DD
  estimateMin: number;
  energy: Energy;
  steps: Step[];
  status: Status;
  createdAt: number;
  completedAt: number | null;
}

export interface Dump {
  id: number;
  content: string;
  processed: boolean;
  createdAt: number;
}

export interface Session {
  id: number | null;
  taskId: number | null;
  taskTitle: string;
  minutes: number;
  completed: boolean;
  startedAt: number;
  endedAt: number;
}

export interface Snapshot {
  tasks: Task[];
  dumps: { content: string; processed: boolean; createdAt: number }[];
  sessions: Session[];
  settings: string | null;
  exportedAt: number;
}

export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Si è verificato un errore imprevisto.";
}

export const api = {
  listProfiles: () => invoke<Profile[]>("list_profiles"),
  register: (username: string, displayName: string, password: string, avatarColor: string) =>
    invoke<Profile>("register", { username, displayName, password, avatarColor }),
  login: (username: string, password: string) => invoke<Profile>("login", { username, password }),
  logout: () => invoke<void>("logout"),
  currentUser: () => invoke<Profile | null>("current_user"),
  updateProfile: (displayName: string, avatarColor: string) =>
    invoke<Profile>("update_profile", { displayName, avatarColor }),
  changePassword: (oldPassword: string, newPassword: string) =>
    invoke<void>("change_password", { oldPassword, newPassword }),
  deleteAccount: (password: string) => invoke<void>("delete_account", { password }),

  listTasks: () => invoke<Task[]>("list_tasks"),
  saveTask: (task: Task) => invoke<Task>("save_task", { task }),
  deleteTask: (id: number) => invoke<void>("delete_task", { id }),

  listDumps: () => invoke<Dump[]>("list_dumps"),
  addDump: (content: string) => invoke<number>("add_dump", { content }),
  setDumpProcessed: (id: number, processed: boolean) =>
    invoke<void>("set_dump_processed", { id, processed }),
  deleteDump: (id: number) => invoke<void>("delete_dump", { id }),

  addSession: (session: Session) => invoke<number>("add_session", { session }),
  listSessions: (since: number) => invoke<Session[]>("list_sessions", { since }),

  exportAll: () => invoke<Snapshot>("export_all"),
  importAll: (snapshot: Snapshot) => invoke<void>("import_all", { snapshot }),

  getSettings: () => invoke<string | null>("get_settings"),
  saveSettings: (data: string) => invoke<void>("save_settings", { data }),
};

export function newTask(partial: Partial<Task> = {}): Task {
  return {
    id: null,
    title: "",
    notes: "",
    subject: "",
    project: "",
    priority: 2,
    dueDate: null,
    estimateMin: 30,
    energy: "media",
    steps: [],
    status: "todo",
    createdAt: Date.now(),
    completedAt: null,
    ...partial,
  };
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}
