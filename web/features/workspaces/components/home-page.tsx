"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowRightIcon, FolderGit2Icon, FolderPlusIcon, GitBranchIcon, LayersIcon, Loader2Icon, SearchIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"
import type { ProjectSummary, WorkspacesView } from "@shared"
import { View } from "@/lib/constants"
import { workspaceApi } from "@/lib/api/endpoints"
import { useAppStore } from "@/lib/store/app-store"
import { cn } from "@/lib/utils"
import { PageActions } from "@/components/layout/page-actions"
import { ToneBadge } from "@/components/kit/badge"
import { EmptyState, ErrorState, LoadingState } from "@/components/kit/state-view"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SettingsSection } from "@/features/settings/lib/constants"

const refOf = (p: Pick<ProjectSummary, "workspace" | "name">) => `${p.workspace}/${p.name}`

/**
 * Home: the first thing Cox shows. Every workspace with its projects and their repos (branch, which
 * repo hosts the team), which project this window runs and which run elsewhere. Open switches to a
 * project, starting its server in the background when it isn't running yet.
 */
export function HomePage() {
  const showSettings = useAppStore((s) => s.showSettings)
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
  const load = () => {
    setError(null)
    fetchAll()
  }

  const q = query.trim().toLowerCase()
  const workspaces = useMemo(() => {
    if (!data) return []
    if (!q) return data.workspaces
    const hit = (p: ProjectSummary) => p.name.includes(q) || p.workspace.includes(q) || p.repos.some((r) => r.id.toLowerCase().includes(q) || r.path.toLowerCase().includes(q))
    return data.workspaces.map((w) => ({ ...w, projects: w.name.includes(q) ? w.projects : w.projects.filter(hit) })).filter((w) => w.projects.length || w.name.includes(q))
  }, [data, q])

  const newProject = () => showSettings(SettingsSection.Workspace)
  const totals = data
    ? {
        workspaces: data.workspaces.length,
        projects: data.workspaces.reduce((n, w) => n + w.projects.length, 0),
        repos: new Set(data.workspaces.flatMap((w) => w.projects.flatMap((p) => p.repos.map((r) => r.path)))).size,
      }
    : null

  return (
    <div className="absolute inset-0 overflow-y-auto">
      <PageActions>
        <Button size="sm" onClick={newProject}>
          <FolderPlusIcon /> New project
        </Button>
      </PageActions>
      <div className="mx-auto max-w-6xl space-y-8 px-6 py-6 pb-24">
        {error ? (
          <ErrorState title="Couldn't load your workspaces" error={error} onRetry={load} />
        ) : !data || !totals ? (
          <LoadingState label="Loading workspaces…" />
        ) : totals.workspaces === 0 ? (
          <EmptyState
            icon={LayersIcon}
            title="No workspaces yet"
            description="A workspace groups projects; a project is one or more repos the team works on together, like a backend and a frontend."
            action={<Button onClick={newProject}><FolderPlusIcon /> Create a project</Button>}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground tabular-nums">
                {totals.workspaces} {totals.workspaces === 1 ? "workspace" : "workspaces"} · {totals.projects} {totals.projects === 1 ? "project" : "projects"} · {totals.repos} {totals.repos === 1 ? "repo" : "repos"}
              </p>
              <div className="relative w-full sm:w-72">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input id="home-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a project or repo…" aria-label="Find a project or repo" className="pl-8" autoComplete="off" />
              </div>
            </div>

            {!data.current && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed bg-surface/50 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">This window runs a single folder</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">{data.projectRoot}</p>
                </div>
                <Button size="sm" variant="outline" onClick={newProject}>Save it as a project</Button>
              </div>
            )}

            {workspaces.length === 0 ? (
              <EmptyState compact icon={SearchIcon} title={`Nothing matches “${query.trim()}”`} description="Search looks at workspace, project and repo names and folders." />
            ) : (
              workspaces.map((w) => (
                <section key={w.name} aria-labelledby={`ws-${w.name}`} className="space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2">
                    <LayersIcon className="size-4 text-muted-foreground" aria-hidden />
                    <h2 id={`ws-${w.name}`} className="text-sm font-semibold tracking-tight">{w.name}</h2>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {w.projects.length} {w.projects.length === 1 ? "project" : "projects"}
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {w.projects.map((p) => (
                      <ProjectCard key={refOf(p)} project={p} />
                    ))}
                    {w.projects.length === 0 && (
                      <button
                        type="button"
                        onClick={newProject}
                        className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <FolderPlusIcon className="size-5" aria-hidden />
                        Add the first project to {w.name}
                      </button>
                    )}
                  </div>
                </section>
              ))
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ProjectCard({ project: p }: { project: ProjectSummary }) {
  const setView = useAppStore((s) => s.setView)
  const [opening, setOpening] = useState(false)
  const ref = refOf(p)
  const missing = p.repos.filter((r) => r.missing).length

  const open = async () => {
    if (p.current) return setView(View.Team)
    setOpening(true)
    const pending = p.running ? null : toast.loading(`Starting ${ref}…`, { description: "Cox runs one project per window; this one gets its own." })
    try {
      const out = await workspaceApi.open(ref)
      if (out.current || !out.url) {
        setView(View.Team)
        return
      }
      window.location.assign(out.url)
    } catch (e) {
      toast.error(`Couldn't open ${ref}`, { description: (e as Error).message })
    } finally {
      if (pending !== null) toast.dismiss(pending)
      setOpening(false)
    }
  }

  return (
    <article
      className={cn(
        "flex flex-col rounded-xl border bg-surface shadow-xs transition-colors",
        p.current ? "border-brand/50" : "hover:border-foreground/20"
      )}
    >
      <header className="flex items-start gap-3 p-4 pb-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-background font-mono text-xs font-semibold uppercase" aria-hidden>
          {p.name.slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-medium leading-tight">{p.name}</h3>
          <p className="truncate font-mono text-xs text-muted-foreground">{ref}</p>
        </div>
        {p.current ? (
          <ToneBadge tone="success" dot size="sm">This window</ToneBadge>
        ) : p.running ? (
          <ToneBadge tone="info" dot pulse size="sm">Running</ToneBadge>
        ) : null}
      </header>

      <ul className="flex-1 space-y-1 px-4 pb-3" aria-label={`Repos in ${p.name}`}>
        {p.repos.map((r) => (
          <li key={r.id} className="flex min-w-0 items-start gap-2 rounded-md bg-background/60 px-2 py-1.5" title={r.path}>
            {r.missing ? <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-(--danger-ink)" aria-hidden /> : <FolderGit2Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm">{r.id}</span>
                {r.id === p.primary && <span className="shrink-0 rounded border px-1 text-[10px] tracking-wide text-muted-foreground uppercase" title="Hosts the team, board and settings">primary</span>}
              </div>
              {r.missing ? (
                <p className="text-xs text-(--danger-ink)">Folder missing: {r.path}</p>
              ) : r.branch ? (
                <p className="flex min-w-0 items-center gap-1 font-mono text-xs text-muted-foreground">
                  <GitBranchIcon className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{r.branch}</span>
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <footer className="flex items-center justify-between gap-2 border-t px-4 py-2.5">
        <span className="text-xs text-muted-foreground tabular-nums">
          {missing ? `${missing} missing · ` : ""}
          {p.repos.length} {p.repos.length === 1 ? "repo" : "repos"}
        </span>
        <Button size="sm" variant={p.current ? "outline" : "default"} onClick={open} disabled={opening} aria-label={p.current ? `Go to the team of ${ref}` : `Open ${ref}`}>
          {opening ? <Loader2Icon className="animate-spin" /> : null}
          {p.current ? "Go to team" : opening ? (p.running ? "Opening…" : "Starting…") : "Open"}
          {!opening && <ArrowRightIcon />}
        </Button>
      </footer>
    </article>
  )
}
