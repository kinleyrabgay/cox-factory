"use client"

import { useCallback, useEffect, useState } from "react"
import { CopyIcon, FolderGit2Icon, FolderPlusIcon, Loader2Icon, MoreHorizontalIcon, StarIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import type { WorkspacesView, WorkspaceView } from "@shared"
import { workspaceApi } from "@/lib/api/endpoints"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Callout } from "@/components/kit/callout"
import { ToneBadge } from "@/components/kit/badge"
import { SettingsCard } from "@/features/settings/components/settings-card"
import { SettingsRow, SettingsRows } from "@/features/settings/components/settings-rows"
import { SettingsSection } from "@/features/settings/lib/constants"
import { useWorkspaceStore } from "../lib/workspace-store"

const copy = (text: string) =>
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success("Copied"))
    .catch(() => toast.error("Couldn't copy"))

/** A shell command with a copy button. */
function Command({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border bg-sunken px-3 py-2">
      <code className="min-w-0 flex-1 truncate font-mono text-xs">{text}</code>
      <Button size="icon-xs" variant="ghost" aria-label="Copy command" onClick={() => copy(text)}>
        <CopyIcon />
      </Button>
    </div>
  )
}

/**
 * Settings → Projects: the repos of the project this server runs, and every workspace's projects.
 * Repos and the primary repo apply after a restart; each repo's app settings (dev command, URL) apply right away.
 */
export function WorkspaceSection() {
  const current = useWorkspaceStore((s) => s.workspace)
  const [view, setView] = useState<WorkspacesView | null>(null)
  const [live, setLive] = useState<WorkspaceView | null>(current)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    workspaceApi
      .list()
      .then((v) => (setView(v), setError(null)))
      .catch((e: Error) => setError(e.message))
    workspaceApi
      .get()
      .then(setLive)
      .catch(() => {})
  }, [])
  useEffect(load, [load])

  return (
    <SettingsCard
      id={SettingsSection.Workspace}
      aside={
        live ? (
          <ToneBadge tone="brand" icon={FolderGit2Icon}>
            {live.workspace}/{live.name} · {live.repos.length} repos
          </ToneBadge>
        ) : undefined
      }
    >
      {error ? (
        <p className="text-sm text-muted-foreground">{error}</p>
      ) : !view ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : live ? (
        <CurrentWorkspace live={live} onChanged={load} />
      ) : (
        <CreateProject projectRoot={view.projectRoot} workspaces={view.workspaces.map((w) => w.name)} onCreated={load} />
      )}
      {view && (
        <SettingsRows className="mt-5">
          {live && (
            <SettingsRow
              label="New project"
              hint="Group repos you work on together into a project"
              sheet={{ title: "New project", content: <CreateProject projectRoot={view.projectRoot} workspaces={view.workspaces.map((w) => w.name)} onCreated={load} /> }}
            />
          )}
          <SettingsRow
            label="All workspaces"
            hint="Other projects and how to start them"
            value={
              <span className="text-xs tabular-nums">
                {view.workspaces.length} · {view.workspaces.reduce((n, w) => n + w.projects.filter((p) => !p.current).length, 0)} other projects
              </span>
            }
            sheet={{ title: "All workspaces", content: <AllProjects view={view} onChanged={load} /> }}
          />
        </SettingsRows>
      )}
    </SettingsCard>
  )
}

function CurrentWorkspace({ live, onChanged }: { live: WorkspaceView; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [path, setPath] = useState("")
  const edit = async (key: string, change: Parameters<typeof workspaceApi.edit>[1], done?: string) => {
    setBusy(key)
    try {
      await workspaceApi.edit(null, change)
      if (done) toast.success(done)
      onChanged()
      return true
    } catch (e) {
      toast.error((e as Error).message)
      return false
    } finally {
      setBusy(null)
    }
  }
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!path.trim()) return
    if (await edit("add", { add: path.trim() }, "Repo added. Restart to work on it.")) setPath("")
  }

  return (
    <div className="space-y-5">
      {live.restartNeeded && (
        <Callout tone="warning" title="Restart to apply">
          <p>The project&apos;s repos changed since Cox started. Stop it and run:</p>
          <div className="mt-2">
            <Command text={`cox start --project ${live.workspace}/${live.name}`} />
          </div>
        </Callout>
      )}
      <section className="space-y-2" aria-labelledby="ws-repos">
        <h3 id="ws-repos" className="text-sm font-medium">
          Repos <span className="font-normal text-muted-foreground tabular-nums">{live.repos.length}</span>
        </h3>
        <ul className="divide-y rounded-xl border">
          {live.repos.map((r) => (
            <li key={r.id} className="space-y-2.5 px-3 py-3">
              <div className="flex items-center gap-3">
                <FolderGit2Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm">
                    <span className="truncate font-medium">{r.name}</span>
                    {r.primary && (
                      <ToneBadge size="sm" tone="brand">
                        Primary
                      </ToneBadge>
                    )}
                    {r.branch && <span className="truncate font-mono text-xs text-muted-foreground">{r.branch}</span>}
                  </span>
                  <span className="block truncate font-mono text-xs text-muted-foreground">{r.root}</span>
                </span>
                {!r.primary && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon-sm" variant="ghost" aria-label={`More for ${r.name}`} disabled={!!busy}>
                        <MoreHorizontalIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => edit(`primary:${r.id}`, { primary: r.id }, `${r.name} will host the team after a restart.`)}>
                        <StarIcon /> Make primary
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => edit(`remove:${r.id}`, { remove: r.id }, `${r.name} removed. Restart to apply.`)}>
                        <Trash2Icon /> Remove from project
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
              <AppFields repo={r.id} devCommand={r.devCommand} url={r.url} onSave={(change) => edit(`app:${r.id}`, { repo: r.id, ...change }, "Saved")} />
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          The primary repo hosts the team, board, settings and budgets. Security scans, risk and PR gates cover every repo a goal changes.
        </p>
      </section>

      <form onSubmit={add} className="space-y-1.5" aria-labelledby="ws-add">
        <Label id="ws-add" htmlFor="ws-add-path" className="text-sm font-medium">
          Add a repo
        </Label>
        <div className="flex gap-2">
          <Input id="ws-add-path" value={path} onChange={(e) => setPath(e.target.value)} placeholder="/Users/you/code/api" className="font-mono text-xs" autoComplete="off" spellCheck={false} />
          <Button type="submit" disabled={!path.trim() || busy === "add"}>
            {busy === "add" ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <FolderPlusIcon data-icon="inline-start" />}
            Add
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">A git checkout on this machine, not inside another repo of the project.</p>
      </form>
    </div>
  )
}

/** How QA runs a repo's app. Saved when you leave the field; applies right away. */
function AppFields({ repo, devCommand, url, onSave }: { repo: string; devCommand?: string; url?: string; onSave: (change: { devCommand?: string; url?: string }) => void }) {
  const [cmd, setCmd] = useState(devCommand ?? "")
  const [link, setLink] = useState(url ?? "")
  return (
    <div className="grid gap-2 pl-7 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor={`ws-cmd-${repo}`} className="text-xs text-muted-foreground">
          Dev command
        </Label>
        <Input
          id={`ws-cmd-${repo}`}
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          onBlur={() => cmd.trim() !== (devCommand ?? "") && onSave({ devCommand: cmd.trim() })}
          placeholder="npm run dev"
          className="font-mono text-xs"
          spellCheck={false}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`ws-url-${repo}`} className="text-xs text-muted-foreground">
          App URL
        </Label>
        <Input
          id={`ws-url-${repo}`}
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onBlur={() => link.trim() !== (url ?? "") && onSave({ url: link.trim() })}
          placeholder="http://localhost:3000"
          className="font-mono text-xs"
          spellCheck={false}
        />
      </div>
    </div>
  )
}

/** Every workspace and its projects (the running one is marked), with each project's start command. */
function AllProjects({ view, onChanged }: { view: WorkspacesView; onChanged: () => void }) {
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const workspaces = view.workspaces
  const addWorkspace = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    setBusy(true)
    try {
      await workspaceApi.createWorkspace(n)
      onChanged()
      setName("")
      toast.success(`Workspace ${n} created`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-4 text-sm">
        {workspaces.map((w) => (
          <section key={w.name} className="space-y-2" aria-label={`Workspace ${w.name}`}>
            <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{w.name}</h4>
            {w.projects.length === 0 ? (
              <p className="text-xs text-muted-foreground">No projects yet.</p>
            ) : (
              <ul className="space-y-3">
                {w.projects.map((p) => (
                  <li key={p.name} className="space-y-1.5">
                    <p className="flex items-center gap-2 text-sm">
                      <span className="font-medium">{p.name}</span>
                      {p.current && (
                        <ToneBadge size="sm" tone="brand">
                          Running
                        </ToneBadge>
                      )}
                      <span className="truncate text-muted-foreground">· {p.repos.map((r) => r.id).join(", ")}</span>
                    </p>
                    {!p.current && <Command text={p.start} />}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <form onSubmit={addWorkspace} className="flex gap-2" aria-label="New workspace">
          <Input value={name} onChange={(e) => setName(e.target.value.toLowerCase())} placeholder="New workspace, e.g. acme" pattern="[a-z0-9][a-z0-9-]{0,39}" title="Lowercase letters, digits and dashes" autoComplete="off" className="text-xs" />
          <Button type="submit" variant="outline" disabled={busy || !name.trim()}>
            {busy ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <FolderPlusIcon data-icon="inline-start" />}
            Add workspace
          </Button>
        </form>
    </div>
  )
}

function CreateProject({ projectRoot, workspaces, onCreated }: { projectRoot: string; workspaces: string[]; onCreated: () => void }) {
  const [name, setName] = useState("")
  const [workspace, setWorkspace] = useState(workspaces.includes("default") || !workspaces.length ? "default" : workspaces[0]!)
  const [paths, setPaths] = useState(`${projectRoot}\n`)
  const [busy, setBusy] = useState(false)
  const [start, setStart] = useState<string | null>(null)
  const [shared, setShared] = useState<string[]>([])
  const options = workspaces.includes("default") ? workspaces : ["default", ...workspaces]
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const list = paths
        .split("\n")
        .map((p) => p.trim())
        .filter(Boolean)
      const res = await workspaceApi.create({ name: name.trim(), paths: list, workspace })
      setStart(res.start)
      setShared(res.sharedWith ?? [])
      onCreated()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (start) {
    return (
      <Callout tone="success" title="Project created">
        <p>Stop Cox and start it on the project:</p>
        <div className="mt-2">
          <Command text={start} />
        </div>
        {shared.length > 0 && <p className="mt-2 text-xs">Some of its repos are also in {shared.join(", ")}; those projects share their context maps.</p>}
      </Callout>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-label="Create a project">
      <p className="text-sm text-muted-foreground">
        Work on several repos as one, like a web app and its API: one team, one board, one map, and a linked pull request per repo. The first repo hosts the team. Projects live in a workspace.
      </p>
      {/* Two short fields side by side, the repo list full width under them: it reads well in a narrow sheet. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ws-workspace" className="text-xs text-muted-foreground">
            Workspace
          </Label>
          <Select value={workspace} onValueChange={setWorkspace}>
            <SelectTrigger id="ws-workspace" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((w) => (
                <SelectItem key={w} value={w}>
                  {w}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ws-name" className="text-xs text-muted-foreground">
            Project name
          </Label>
          <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value.toLowerCase())} placeholder="shop" pattern="[a-z0-9][a-z0-9-]{0,39}" title="Lowercase letters, digits and dashes" autoComplete="off" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ws-paths" className="text-xs text-muted-foreground">
            Repo folders, one per line
          </Label>
          <Textarea
            id="ws-paths"
            value={paths}
            onChange={(e) => setPaths(e.target.value)}
            rows={3}
            placeholder={"/Users/you/code/web\n/Users/you/code/api"}
            className="rounded-xl font-mono text-xs leading-relaxed break-all"
            spellCheck={false}
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy || !name.trim()}>
          {busy ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <FolderPlusIcon data-icon="inline-start" />}
          Create project
        </Button>
      </div>
    </form>
  )
}
