"use client"

import { create } from "zustand"
import type { CapacityLoad, TeamCapacity } from "@shared"
import { request } from "@/lib/api/client"
import { readCache, writeCache } from "@/lib/swr-cache"

export type LoadFilter = "all" | CapacityLoad
export type TeamLayout = "list" | "grid"

interface CapacityState {
  data: TeamCapacity | null
  loading: boolean
  error: string | null
  filter: LoadFilter
  /** List rows or grid tiles; remembered in this browser. */
  layout: TeamLayout
}

// Last capacity shown at once after a reload; refreshed in the background.
export const useCapacityStore = create<CapacityState>(() => ({ data: readCache<TeamCapacity>("capacity"), loading: false, error: null, filter: "all", layout: readCache<TeamLayout>("team.layout", Infinity) ?? "list" }))

export const setCapacityFilter = (filter: LoadFilter) => useCapacityStore.setState({ filter })
export const setTeamLayout = (layout: TeamLayout) => {
  useCapacityStore.setState({ layout })
  writeCache("team.layout", layout)
}

let followUp: ReturnType<typeof setTimeout> | undefined

/** Load the team's capacity; `refresh` re-reads GitHub instead of the server's 10 minute cache. */
export async function loadCapacity(refresh = false) {
  if (useCapacityStore.getState().loading) return
  useCapacityStore.setState({ loading: true, error: null })
  try {
    const data = await request<TeamCapacity>("GET", `/ba/capacity${refresh ? "?refresh=1" : ""}`)
    useCapacityStore.setState({ data, loading: false })
    if (!data.partial) writeCache("capacity", data)
    // Board-only numbers, or older ones being refreshed: ask again shortly for the full result.
    if (data.partial || data.refreshing) {
      clearTimeout(followUp)
      followUp = setTimeout(() => void loadCapacity(false), 3000)
    }
  } catch (e) {
    useCapacityStore.setState({ error: (e as Error).message, loading: false })
  }
}
