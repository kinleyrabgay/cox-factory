"use client"

import { create } from "zustand"
import type { BaLink, BaProject, LinkKind } from "@shared"
import { request } from "@/lib/api/client"

export const baApi = {
  projects: () => request<{ projects: BaProject[]; defaultParent: string }>("GET", "/ba/projects"),
  create: (input: { name: string; parent?: string; links?: string[] }) =>
    request<{ project: BaProject; created: string[] }>("POST", "/ba/projects", input),
  add: (root: string) => request<{ project: BaProject }>("POST", "/ba/projects/add", { root }),
  remove: (root: string) => request<{ projects: BaProject[] }>("POST", "/ba/projects/remove", { root }),
  open: (root: string) => request<{ url: string | null; current: boolean; started: boolean }>("POST", "/ba/projects/open", { root }),
  links: () => request<{ links: BaLink[] }>("GET", "/ba/links"),
  link: (url: string, kind?: LinkKind) =>
    request<{ links: BaLink[]; added: BaLink[]; boardError?: string }>("POST", "/ba/links", { url, ...(kind ? { kind } : {}) }),
  editLink: (url: string, change: { label?: string; kind?: LinkKind; newUrl?: string }) => request<{ links: BaLink[] }>("PATCH", "/ba/links", { url, ...change }),
  unlink: (url: string) => request<{ links: BaLink[] }>("POST", "/ba/links/remove", { url }),
}

interface BaProjectsState {
  projects: BaProject[]
  defaultParent: string
  loaded: boolean
  error: string | null
  load(): Promise<void>
}

export const useBaProjects = create<BaProjectsState>((set) => ({
  projects: [],
  defaultParent: "",
  loaded: false,
  error: null,
  load: async () => {
    try {
      const out = await baApi.projects()
      set({ projects: out.projects, defaultParent: out.defaultParent, loaded: true, error: null })
    } catch (err) {
      set({ loaded: true, error: (err as Error).message })
    }
  },
}))

/** Switch to another BA project: its server's URL (started in the background if needed), landing on the BA UI. */
export async function openBaProject(root: string): Promise<void> {
  const out = await baApi.open(root)
  // Another project runs on its own server (another port): a full page load, not a client route.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (out.url) window.location.assign(`${out.url.split("#")[0]}#/ba/stories`)
}
