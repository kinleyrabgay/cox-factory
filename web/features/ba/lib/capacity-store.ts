"use client"

import { create } from "zustand"
import type { CapacityLoad, TeamCapacity } from "@shared"
import { request } from "@/lib/api/client"

export type LoadFilter = "all" | CapacityLoad

interface CapacityState {
  data: TeamCapacity | null
  loading: boolean
  error: string | null
  filter: LoadFilter
}

export const useCapacityStore = create<CapacityState>(() => ({ data: null, loading: false, error: null, filter: "all" }))

export const setCapacityFilter = (filter: LoadFilter) => useCapacityStore.setState({ filter })

/** Load the team's capacity; `refresh` re-reads GitHub instead of the server's 10 minute cache. */
export async function loadCapacity(refresh = false) {
  if (useCapacityStore.getState().loading) return
  useCapacityStore.setState({ loading: true, error: null })
  try {
    const data = await request<TeamCapacity>("GET", `/ba/capacity${refresh ? "?refresh=1" : ""}`)
    useCapacityStore.setState({ data, loading: false })
  } catch (e) {
    useCapacityStore.setState({ error: (e as Error).message, loading: false })
  }
}
