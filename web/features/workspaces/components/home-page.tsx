"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowRightIcon, ChevronRightIcon, FolderPlusIcon, GitBranchIcon, LayersIcon, Loader2Icon, SearchIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"
import { APP_NAME, APP_VERSION, type ProjectSummary, type WorkspacesView } from "@shared"
import { View } from "@/lib/constants"
import { workspaceApi } from "@/lib/api/endpoints"
import { useAppStore } from "@/lib/store/app-store"
import { cn } from "@/lib/utils"
import { LogoMark } from "@/components/kit/logo"
import { ToneBadge } from "@/components/kit/badge"
import { EmptyState, ErrorState, LoadingState } from "@/components/kit/state-view"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SettingsSection } from "@/features/settings/lib/constants"

const refOf = (p: Pick<ProjectSummary, "workspace" | "name">) => `${p.workspace}/${p.name}`
/** Show search once the list is long enough to need it. */
const SEARCH_FROM = 6

/**
 * Home: the screen Cox opens on. Full window, no sidebar: pick a project to work on. Every
 * workspace with its projects and their repos (branch, which one hosts the team), which project
 * this window runs and which run elsewhere. Picking another project opens its server, starting it
 * in the background when it isn't running.
 */
export function HomePage() {
  const showSettings = useAppStore((s) => s.showSettings)
  const setView = useAppStore((s) => s.setView)
  const [data, setData] = useState<WorkspacesView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")

  const fetchAll = () =>
    workspaceApi
      .list()
      .then((v) => (setData(v), setError(null)))
      .catch((e: Error) => setError(e.message))
  useEffect(() => {
    fetchAll()
  }, [])
  const retry = () => {
    setError(null)
    fetchAll()
  }

  const q = query.trim().toLowerCase()
  const workspaces = useMemo(() => {
    if (!data) return []
    if (!q) return data.workspaces
    const hit = (p: ProjectSummary) => p.name.toLowerCase().includes(q) || p.repos.some((r) => r.id.toLowerCase().includes(q) || r.path.toLowerCase().includes(q))
    return data.workspaces.map((w) => ({ ...w, projects: w.name.toLowerCase().includes(q) ? w.projects : w.projects.filter(hit) })).filter((w) => w.projects.length)
  }, [data, q])

  const projectCount = data?.workspaces.reduce((n, w) => n + w.projects.length, 0) ?? 0
  const currentRef = data?.current ? `${data.current.workspace}/${data.current.project}` : null
  const newProject = () => showSettings(SettingsSection.Workspace)

  return (
    <main className="fixed inset-0 z-20 overflow-y-auto bg-background">
      <div className="mx-auto flex min-h-full w-full max-w-xl flex-col px-4 pt-[max(3rem,12vh)] pb-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <LogoMark className="size-11" />
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-balance">Where to?</h1>
            <p className="text-sm text-pretty text-muted-foreground">Pick a project to work on. A project is one or more repos your team of bots works on together.</p>
          </div>
        </div>

        <div className="mt-8 flex-1 space-y-6">
          {error ? (
            <ErrorState title="Couldn't load your workspaces" error={error} onRetry={retry} />
          ) : !data ? (
            <LoadingState label="Loading workspaces…" />
          ) : data.workspaces.length === 0 ? (
            <EmptyState
              compact
              icon={LayersIcon}
              title="No projects yet"
              description="Group the repos you work on together, like a backend and a frontend, into a project."
            />
          ) : (
            <>
              {projectCount >= SEARCH_FROM && (
                <div className="relative">
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input id="home-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a project or repo…" aria-label="Find a project or repo" className="h-10 pl-9" autoComplete="off" />
                </div>
              )}

              {workspaces.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Nothing matches “{query.trim()}”.</p>
              ) : (
                workspaces.map((w) => (
                  <section key={w.name} aria-labelledby={`ws-${w.name}`} className="space-y-2">
                    <h2 id={`ws-${w.name}`} className="flex items-center gap-1.5 px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      <LayersIcon className="size-3.5" aria-hidden />
                      {w.name}
                    </h2>
                    <ul className="divide-y overflow-hidden rounded-xl border bg-surface shadow-xs">
                      {w.projects.map((p) => (
                        <li key={refOf(p)}>
                          <ProjectRow project={p} />
                        </li>
                      ))}
                      {w.projects.length === 0 && (
                        <li>
                          <button type="button" onClick={newProject} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:bg-accent/50 focus-visible:outline-none">
                            <FolderPlusIcon className="size-4" aria-hidden />
                            No projects in {w.name} yet. Add one
                          </button>
                        </li>
                      )}
                    </ul>
                  </section>
                ))
              )}
            </>
          )}

          {data && (
            <Button variant="outline" className="h-10 w-full" onClick={newProject}>
              <FolderPlusIcon /> New project
            </Button>
          )}
        </div>

        <footer className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>
            {APP_NAME} {APP_VERSION}
          </span>
          {currentRef ? (
            <button type="button" onClick={() => setView(View.Team)} className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline focus-visible:outline-none">
              Continue with {currentRef} <ArrowRightIcon className="size-3" aria-hidden />
            </button>
          ) : data ? (
            <button type="button" onClick={() => setView(View.Team)} className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline focus-visible:outline-none" title={data.projectRoot}>
              Continue with this folder <ArrowRightIcon className="size-3" aria-hidden />
            </button>
          ) : null}
        </footer>
      </div>
    </main>
  )
}

function ProjectRow({ project: p }: { project: ProjectSummary }) {
  const setView = useAppStore((s) => s.setView)
  const [opening, setOpening] = useState(false)
  const ref = refOf(p)

  const open = async () => {
    if (p.current) return setView(View.Team)
    setOpening(true)
    try {
      const out = await workspaceApi.open(ref)
      if (out.current || !out.url) return setView(View.Team)
      window.location.assign(out.url)
    } catch (e) {
      toast.error(`Couldn't open ${ref}`, { description: (e as Error).message })
      setOpening(false)
    }
  }

  return (
    <button
      type="button"
      onClick={open}
      disabled={opening}
      aria-label={p.current ? `Continue with ${ref} (this window)` : `Open ${ref}`}
      className={cn(
        "group flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none disabled:cursor-progress",
        p.current && "bg-brand/5"
      )}
    >
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border bg-background font-mono text-xs font-semibold uppercase" aria-hidden>
        {p.name.slice(0, 2)}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{p.name}</span>
          {p.current ? (
            <ToneBadge tone="success" dot size="sm">This window</ToneBadge>
          ) : p.running ? (
            <ToneBadge tone="info" dot size="sm">Running</ToneBadge>
          ) : null}
        </div>
        <ul className="space-y-0.5" aria-label={`Repos in ${p.name}`}>
          {p.repos.map((r) => (
            <li key={r.id} className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={r.path}>
              {r.missing && <TriangleAlertIcon className="size-3 shrink-0 text-(--danger-ink)" aria-hidden />}
              <span className={cn("min-w-0 truncate", r.missing && "text-(--danger-ink)")}>{r.id}</span>
              {r.id === p.primary && <span className="shrink-0 text-[10px] tracking-wide uppercase opacity-70">primary</span>}
              {r.missing ? (
                <span className="shrink-0 text-(--danger-ink)">· folder missing</span>
              ) : r.branch ? (
                <span className="flex min-w-0 shrink items-center gap-1 font-mono">
                  <GitBranchIcon className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{r.branch}</span>
                </span>
              ) : null}
              {!r.missing && r.mapBehind === null ? (
                <span className="shrink-0 opacity-70" title="Cox hasn't mapped this repo yet; it does on the next start.">· not mapped</span>
              ) : !r.missing && r.mapBehind ? (
                <span className="shrink-0 text-(--warning-ink)" title="The code moved on since the map was built. Open the project and update its maps in Context.">
                  · map {r.mapBehind} {r.mapBehind === 1 ? "commit" : "commits"} behind
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
      <span className="mt-2 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden>
        {opening ? <Loader2Icon className="size-4 animate-spin" /> : <ChevronRightIcon className="size-4" />}
      </span>
    </button>
  )
}
