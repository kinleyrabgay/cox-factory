import { create } from "zustand"
import type { Goal, RequirementsPack, RequirementsPackDetail } from "@shared"
import { request } from "@/lib/api/client"

interface RequirementsState {
  packs: RequirementsPack[]
  loaded: boolean
  set(packs: RequirementsPack[]): void
  load(): Promise<void>
}

/** Business-analyst requirements packs: fetched once, then kept live by the StateType.Requirements push. */
export const useRequirementsStore = create<RequirementsState>((set) => ({
  packs: [],
  loaded: false,
  set: (packs) => set({ packs, loaded: true }),
  load: async () => {
    try {
      set({ packs: await request<RequirementsPack[]>("GET", "/requirements"), loaded: true })
    } catch {
      // Older servers have no requirements packs.
      set({ loaded: true })
    }
  },
}))

const seg = encodeURIComponent

/** Pack actions. The server pushes the new list, so callers don't update the store themselves. */
export const requirementsApi = {
  create: (idea: string) => request<RequirementsPack>("POST", "/requirements", { idea }),
  get: (id: string) => request<RequirementsPackDetail>("GET", `/requirements/${seg(id)}`),
  edit: (id: string, text: string) => request<RequirementsPackDetail>("PATCH", `/requirements/${seg(id)}`, { text }),
  retry: (id: string) => request<RequirementsPack>("POST", `/requirements/${seg(id)}/retry`),
  review: (id: string) => request<RequirementsPackDetail>("POST", `/requirements/${seg(id)}/review`),
  publish: (id: string, opts: { repo?: string; draft?: boolean; stories?: string[] } = {}) =>
    request<{ pack: RequirementsPack; results: { story: string; ok: boolean; ref?: string; url?: string; updated?: boolean; error?: string }[] }>("POST", `/requirements/${seg(id)}/publish`, opts),
  toGoal: (id: string) => request<{ goal: Goal; pack: RequirementsPack }>("POST", `/requirements/${seg(id)}/goal`),
  remove: (id: string) => request("DELETE", `/requirements/${seg(id)}`),
}
