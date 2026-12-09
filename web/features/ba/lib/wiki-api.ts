"use client"

import { create } from "zustand"
import type { WikiInfo, WikiPage } from "@shared"
import { request } from "@/lib/api/client"

export interface WikiHit {
  wiki: string
  page: string
  line: number
  text: string
}

const enc = encodeURIComponent
const pagePath = (wiki: string, page: string) => `/ba/wiki/${enc(wiki)}/pages/${enc(page)}`

export const wikiApi = {
  list: () => request<WikiInfo[]>("GET", "/ba/wiki"),
  sync: (wiki: string) => request<WikiPage[]>("POST", `/ba/wiki/${enc(wiki)}/sync`),
  read: (wiki: string, page: string) => request<{ name: string; file: string; text: string }>("GET", pagePath(wiki, page)),
  save: (wiki: string, page: string, text: string, message?: string) =>
    request<{ name: string; file: string; created: boolean }>("PUT", pagePath(wiki, page), { text, ...(message ? { message } : {}) }),
  remove: (wiki: string, page: string) => request<unknown>("DELETE", pagePath(wiki, page)),
  search: (q: string) => request<WikiHit[]>("GET", `/ba/wiki/search?q=${enc(q)}`),
}

/** Letters, digits, spaces and . , ( ) ' & + - */
export const PAGE_NAME_RE = /^[\p{L}\p{N} .,()'&+-]+$/u
export const validPageName = (n: string) => n.trim().length > 0 && n.length <= 120 && PAGE_NAME_RE.test(n)

/** Page URL on GitHub (the file name without .md). */
export const githubPageUrl = (wiki: WikiInfo, file: string) => `${wiki.url.replace(/\/$/, "")}/${enc(file.replace(/\.md$/i, ""))}`

export const sameName = (a: string, b: string) => a.replace(/-/g, " ").toLowerCase() === b.replace(/-/g, " ").toLowerCase()

interface WikiState {
  wikis: WikiInfo[]
  loaded: boolean
  loading: boolean
  error: string | null
  syncing: string | null
  /** The editor has unsaved changes. */
  dirty: boolean
  load(): Promise<void>
  sync(wiki: string): Promise<void>
  setDirty(d: boolean): void
}

export const useWikiStore = create<WikiState>((set, get) => ({
  wikis: [],
  loaded: false,
  loading: false,
  error: null,
  syncing: null,
  dirty: false,
  async load() {
    set({ loading: true })
    try {
      set({ wikis: await wikiApi.list(), loaded: true, error: null })
    } catch (e) {
      set({ error: (e as Error).message, loaded: true })
    } finally {
      set({ loading: false })
    }
  },
  async sync(wiki) {
    set({ syncing: wiki })
    try {
      await wikiApi.sync(wiki)
      await get().load()
    } finally {
      set({ syncing: null })
    }
  },
  setDirty: (dirty) => set({ dirty }),
}))

/** Ask before dropping unsaved edits. */
export function confirmLeave(): boolean {
  if (!useWikiStore.getState().dirty) return true
  if (!window.confirm("You have unsaved changes to this page. Leave without saving?")) return false
  useWikiStore.getState().setDirty(false)
  return true
}
