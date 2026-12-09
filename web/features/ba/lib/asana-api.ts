"use client"

import { readCache, writeCache } from "@/lib/swr-cache"
import { create } from "zustand"
import type { AsanaProject, AsanaStatus, AsanaTask, AsanaTaskDetail } from "@shared"
import { request } from "@/lib/api/client"

const enc = encodeURIComponent

export interface NewTask {
  name: string
  notes?: string
  project?: string
  section?: string
  assignee?: string
  dueOn?: string
}

export interface TaskChange {
  name?: string
  notes?: string
  completed?: boolean
  dueOn?: string | null
  assignee?: string | null
  section?: string
  project?: string
}

export const asanaApi = {
  status: () => request<AsanaStatus>("GET", "/ba/asana"),
  connect: (token: string) => request<{ name: string; email?: string; workspaces: unknown[] }>("PUT", "/ba/asana/token", { token }),
  projects: (fresh = false) => request<AsanaProject[]>("GET", `/ba/asana/projects${fresh ? "?fresh=1" : ""}`),
  tasks: (project: string, completed: boolean, fresh = false) => {
    const q = new URLSearchParams({ ...(completed ? { completed: "1" } : {}), ...(fresh ? { fresh: "1" } : {}) }).toString()
    return request<AsanaTask[]>("GET", `/ba/asana/projects/${enc(project)}/tasks${q ? `?${q}` : ""}`)
  },
  task: (gid: string) => request<AsanaTaskDetail>("GET", `/ba/asana/tasks/${enc(gid)}`),
  create: (input: NewTask) => request<AsanaTask>("POST", "/ba/asana/tasks", input),
  update: (gid: string, change: TaskChange) => request<AsanaTask>("PATCH", `/ba/asana/tasks/${enc(gid)}`, change),
  comment: (gid: string, text: string) => request<unknown>("POST", `/ba/asana/tasks/${enc(gid)}/comments`, { text }),
  remove: (gid: string) => request<unknown>("DELETE", `/ba/asana/tasks/${enc(gid)}`),
}

/** Overdue = due before today (local date), and not completed. */
export function isOverdue(t: Pick<AsanaTask, "dueOn" | "completed">): boolean {
  if (!t.dueOn || t.completed) return false
  const d = new Date()
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  return t.dueOn < today
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("")

export const formatDue = (dueOn: string) => {
  const d = new Date(`${dueOn}T00:00:00`)
  return Number.isNaN(d.getTime()) ? dueOn : d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

interface AsanaState {
  status: AsanaStatus | null
  projects: AsanaProject[]
  /** The project shown on the board. */
  active: string | null
  tasks: AsanaTask[]
  showCompleted: boolean
  loading: boolean
  error: string | null
  loadStatus(): Promise<void>
  /** Re-read; `fresh` skips the server's short cache (the Refresh button). */
  refresh(fresh?: boolean): Promise<void>
  setActive(gid: string): Promise<void>
  setShowCompleted(v: boolean): Promise<void>
  /** Replace one task in the board (after an edit). */
  patch(task: AsanaTask): void
  drop(gid: string): void
  add(task: AsanaTask): void
}

const loadTasks = async (project: string, completed: boolean, fresh = false) => asanaApi.tasks(project, completed, fresh)

/** The last board shown, at once after a reload; refreshed in the background. */
type AsanaSnapshot = { projects: AsanaProject[]; active: string | null; tasks: AsanaTask[] }
const snapshot = readCache<AsanaSnapshot>("asana")

export const useAsanaStore = create<AsanaState>((set, get) => ({
  status: null,
  projects: snapshot?.projects ?? [],
  active: snapshot?.active ?? null,
  tasks: snapshot?.tasks ?? [],
  showCompleted: false,
  loading: false,
  error: null,
  async loadStatus() {
    try {
      const status = await asanaApi.status()
      set({ status })
      if (status.connected) await get().refresh()
    } catch (e) {
      set({ error: (e as Error).message })
    }
  },
  async refresh(fresh = false) {
    set({ loading: true, error: null })
    try {
      const projects = await asanaApi.projects(fresh)
      const cur = get().active
      const active = cur && projects.some((p) => p.gid === cur) ? cur : (projects.find((p) => !p.error)?.gid ?? projects[0]?.gid ?? null)
      const tasks = active ? await loadTasks(active, get().showCompleted, fresh) : []
      set({ projects, active, tasks, loading: false })
      if (!get().showCompleted) writeCache<AsanaSnapshot>("asana", { projects, active, tasks })
    } catch (e) {
      set({ loading: false, error: (e as Error).message })
    }
  },
  async setActive(gid) {
    set({ active: gid, loading: true, error: null, tasks: [] })
    try {
      set({ tasks: await loadTasks(gid, get().showCompleted), loading: false })
    } catch (e) {
      set({ loading: false, error: (e as Error).message })
    }
  },
  async setShowCompleted(showCompleted) {
    set({ showCompleted })
    const { active } = get()
    if (!active) return
    try {
      set({ tasks: await loadTasks(active, showCompleted) })
    } catch (e) {
      set({ error: (e as Error).message })
    }
  },
  patch: (task) => set((s) => ({ tasks: s.tasks.map((t) => (t.gid === task.gid ? task : t)) })),
  drop: (gid) => set((s) => ({ tasks: s.tasks.filter((t) => t.gid !== gid) })),
  add: (task) => set((s) => ({ tasks: [...s.tasks, task] })),
}))
