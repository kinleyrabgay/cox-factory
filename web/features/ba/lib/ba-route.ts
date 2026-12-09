"use client"

import { useSyncExternalStore } from "react"
import { create } from "zustand"

import { BA_PREFIX, DEFAULT_BA_VIEW, BaView, baHash, isBaHash, parseBaHash, type BaRoute } from "./ba-paths"

export { BA_PREFIX, DEFAULT_BA_VIEW, BaView, baHash, isBaHash, parseBaHash, type BaRoute }

interface BaState extends BaRoute {
  go: (view: BaView, parts?: string[]) => void
}

export const useBaStore = create<BaState>((set) => ({
  view: DEFAULT_BA_VIEW,
  parts: [],
  go: (view, parts = []) => set({ view, parts }),
}))

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb)
  window.addEventListener("popstate", cb)
  return () => {
    window.removeEventListener("hashchange", cb)
    window.removeEventListener("popstate", cb)
  }
}

/** Whether the address is a BA route, kept live across back/forward and link clicks. */
export function useIsBaRoute(): boolean {
  return useSyncExternalStore(
    subscribeHash,
    () => isBaHash(window.location.hash),
    () => false,
  )
}
