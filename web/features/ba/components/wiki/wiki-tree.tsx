"use client"

import { useEffect, useMemo, useState } from "react"
import { LinkWikiForm } from "./link-wiki-form"
import { toast } from "sonner"
import { FileTextIcon, Loader2Icon, PlusIcon, RefreshCwIcon, SearchIcon, XIcon } from "lucide-react"
import type { WikiInfo } from "@shared"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { sameName, useWikiStore, wikiApi, type WikiHit } from "@/features/ba/lib/wiki-api"

export interface Selected {
  wiki: string
  page: string
}

const NO_HITS: WikiHit[] = []

function ago(iso?: string): string {
  if (!iso) return "never synced"
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return "synced just now"
  if (s < 3600) return `synced ${Math.floor(s / 60)} min ago`
  if (s < 86400) return `synced ${Math.floor(s / 3600)} h ago`
  return `synced ${new Date(iso).toLocaleDateString()}`
}

function useSearch(q: string) {
  const [hits, setHits] = useState<WikiHit[]>(NO_HITS)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return
    let live = true
    const t = setTimeout(() => {
      setBusy(true)
      wikiApi
        .search(term)
        .then((r) => live && setHits(r))
        .catch((e: Error) => live && (setHits(NO_HITS), toast.error(e.message)))
        .finally(() => live && setBusy(false))
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])
  return { hits: q.trim().length < 2 ? NO_HITS : hits, busy: busy && q.trim().length >= 2 }
}

export function WikiTree({
  wikis,
  selected,
  onOpen,
  onNew,
}: {
  wikis: WikiInfo[]
  selected: Selected | null
  onOpen: (wiki: string, page: string) => void
  onNew: () => void
}) {
  const syncing = useWikiStore((s) => s.syncing)
  const [filter, setFilter] = useState("")
  const [linking, setLinking] = useState(false)
  const [q, setQ] = useState("")
  const { hits, busy } = useSearch(q)
  const searching = q.trim().length >= 2
  const many = wikis.length > 1

  const sync = (id: string) =>
    void useWikiStore
      .getState()
      .sync(id)
      .then(() => toast.success("Wiki synced"))
      .catch((e: Error) => toast.error(e.message))

  const groups = useMemo(() => {
    const f = filter.trim().toLowerCase()
    return wikis.map((w) => {
      const pages = w.pages
        .filter((p) => !f || p.name.toLowerCase().includes(f))
        .sort((a, b) => (sameName(a.name, "Home") ? -1 : sameName(b.name, "Home") ? 1 : a.name.localeCompare(b.name)))
      return { wiki: w, pages }
    })
  }, [wikis, filter])

  return (
    <aside className="flex min-h-0 w-[260px] shrink-0 flex-col border-r bg-card/40">
      <div className="space-y-2 border-b p-3">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search all pages"
            aria-label="Search the wiki"
            className="h-8 pr-7 pl-8 text-[13px]"
          />
          {q && (
            <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <XIcon className="size-3.5" />
            </button>
          )}
        </div>
        {!searching && (
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter pages" aria-label="Filter pages" className="h-8 text-[13px]" />
        )}
        <Button size="sm" className="w-full" onClick={onNew}>
          <PlusIcon /> New page
        </Button>
        {linking ? (
          <LinkWikiForm compact onDone={() => setLinking(false)} />
        ) : (
          <button type="button" onClick={() => setLinking(true)} className="w-full rounded-md px-1 py-0.5 text-left text-xs text-muted-foreground hover:text-foreground">
            + Link another wiki
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {searching ? (
          <div>
            {busy && (
              <p className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground">
                <Loader2Icon className="size-3 animate-spin" /> Searching
              </p>
            )}
            {!busy && hits.length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">No matches.</p>}
            <ul className="space-y-0.5">
              {hits.map((h, i) => (
                <li key={`${h.wiki}/${h.page}/${h.line}/${i}`}>
                  <button
                    type="button"
                    onClick={() => onOpen(h.wiki, h.page)}
                    className="w-full rounded-md px-2 py-1.5 text-left hover:bg-muted"
                  >
                    <span className="block truncate text-[13px] font-medium">
                      {many && <span className="text-muted-foreground">{h.wiki} › </span>}
                      {h.page}
                    </span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      <span className="tabular-nums">{h.line}:</span> {h.text.trim()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          groups.map(({ wiki, pages }) => (
            <section key={wiki.id} className="mb-3">
              <div className="flex items-center gap-1 px-2 py-1">
                <div className="min-w-0 flex-1">
                  {many && <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{wiki.id}</p>}
                  <p className="truncate text-[11px] text-muted-foreground">{ago(wiki.syncedAt)}</p>
                </div>
                <Button size="icon-xs" variant="ghost" aria-label={`Sync ${wiki.id}`} title="Pull the latest from GitHub" disabled={syncing !== null} onClick={() => sync(wiki.id)}>
                  {syncing === wiki.id ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
                </Button>
              </div>
              {wiki.error && <p className="mx-2 mb-1 rounded-md bg-muted px-2 py-1.5 text-xs text-danger-ink">{wiki.error}</p>}
              <ul className="space-y-0.5">
                {pages.map((p) => {
                  const on = selected?.wiki === wiki.id && sameName(selected.page, p.name)
                  return (
                    <li key={p.file}>
                      <button
                        type="button"
                        aria-current={on ? "page" : undefined}
                        onClick={() => onOpen(wiki.id, p.name)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-muted",
                          on && "bg-muted font-medium",
                        )}
                      >
                        <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{p.name}</span>
                      </button>
                    </li>
                  )
                })}
                {pages.length === 0 && !wiki.error && <li className="px-2 py-1 text-xs text-muted-foreground">{filter ? "No pages match." : "No pages yet."}</li>}
              </ul>
            </section>
          ))
        )}
      </div>
    </aside>
  )
}
