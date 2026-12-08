import { create } from "zustand"
import type { Todo } from "@shared"
import { request } from "@/lib/api/client"

interface TodoState {
  todos: Todo[]
  loaded: boolean
  set(todos: Todo[]): void
  load(): Promise<void>
}

/** Your todos for this project: fetched once, then kept live by the StateType.Todos push. */
export const useTodoStore = create<TodoState>((set) => ({
  todos: [],
  loaded: false,
  set: (todos) => set({ todos, loaded: true }),
  load: async () => {
    try {
      set({ todos: await request<Todo[]>("GET", "/todos"), loaded: true })
    } catch {
      // Older servers have no todos; members can't read them. Show none.
      set({ loaded: true })
    }
  },
}))

const seg = encodeURIComponent

/** Todo actions. The server pushes the new list, so callers don't update the store themselves. */
export const todoApi = {
  add: (text: string) => request<Todo>("POST", "/todos", { text }),
  update: (id: number, patch: { text?: string; done?: boolean }) => request<Todo>("PATCH", `/todos/${seg(String(id))}`, patch),
  remove: (id: number) => request("DELETE", `/todos/${seg(String(id))}`),
  clearDone: () => request<{ removed: number }>("POST", "/todos/clear-done"),
  toGoal: (id: number) => request<{ goal: { id: string } }>("POST", `/todos/${seg(String(id))}/goal`),
}
