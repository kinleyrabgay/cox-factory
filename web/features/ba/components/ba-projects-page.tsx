"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { BookOpenIcon, FolderPlusIcon, GitBranchIcon, KanbanSquareIcon, Loader2Icon, PlusIcon, Trash2Icon, XIcon } from "lucide-react"
import type { BaProject } from "@shared"
import { useAppStore } from "@/lib/store/app-store"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { baApi, openBaProject, useBaProjects } from "@/features/ba/lib/ba-api"

const err = (e: unknown) => toast.error((e as Error).message)

/** "repo", "board" or "wiki" for a saved link (the server stores them by kind). */
function LinkRow({ kind, url, onRemove }: { kind: "repo" | "board" | "wiki"; url: string; onRemove?: () => void }) {
  const Icon = kind === "board" ? KanbanSquareIcon : kind === "wiki" ? BookOpenIcon : GitBranchIcon
  return (
    <div className="group flex items-center gap-2 text-sm">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <a href={url} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:underline">
        {url.replace(/^https:\/\/github\.com\//, "")}
      </a>
      {onRemove && (
        <Button variant="ghost" size="icon-sm" className="ml-auto opacity-0 group-hover:opacity-100" aria-label={`Unlink ${url}`} onClick={onRemove}>
          <XIcon />
        </Button>
      )}
    </div>
  )
}

function linksOf(p: BaProject) {
  return [
    ...p.links.repos.map((url) => ({ kind: "repo" as const, url })),
    ...p.links.boards.map((url) => ({ kind: "board" as const, url })),
    ...p.links.wikis.map((url) => ({ kind: "wiki" as const, url })),
  ]
}

/** The open project: its links, with add and remove. */
function CurrentProject({ project, reload }: { project: BaProject; reload: () => void }) {
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const add = async () => {
    const urls = url.split(/\s+/).filter(Boolean)
    if (!urls.length) return
    setBusy(true)
    try {
      const out = await baApi.link(urls)
      if (out.boardError) toast.warning(`Linked, but the board didn't connect: ${out.boardError}`)
      else if (out.added.length) toast.success(`Linked ${out.added.map((l) => l.label).join(", ")}`)
      else toast.message("Already linked.")
      setUrl("")
      reload()
    } catch (e) {
      err(e)
    } finally {
      setBusy(false)
    }
  }
  const links = linksOf(project)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {project.name} <Badge variant="secondary">open</Badge>
        </CardTitle>
        <CardDescription className="font-mono text-xs">{project.root}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          {links.length ? (
            links.map((l) => (
              <LinkRow
                key={l.url}
                {...l}
                onRemove={() =>
                  baApi
                    .unlink(l.url)
                    .then(reload)
                    .catch(err)
                }
              />
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No GitHub links yet. Add the repos stories go to, the Projects board and the wiki.</p>
          )}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/acme/web · /orgs/acme/projects/3 · /acme/web/wiki" />
          <Button type="submit" disabled={busy || !url.trim()}>
            {busy ? <Loader2Icon className="animate-spin" /> : <PlusIcon />} Link
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function NewProjectDialog({ open, onOpenChange, defaultParent, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; defaultParent: string; onDone: (p: BaProject) => void }) {
  const [name, setName] = useState("")
  // Empty means the server's default folder (shown as the placeholder).
  const [parent, setParent] = useState("")
  const [links, setLinks] = useState("")
  const [busy, setBusy] = useState(false)
  const where = parent.trim() || defaultParent
  const submit = async () => {
    setBusy(true)
    try {
      const out = await baApi.create({ name: name.trim(), parent: parent.trim() || undefined, links: links.split(/\s+/).filter(Boolean) })
      toast.success(`Created ${out.project.root}`)
      onDone(out.project)
      onOpenChange(false)
      setName("")
      setLinks("")
    } catch (e) {
      err(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New BA project</DialogTitle>
          <DialogDescription>A folder with its own .cox/ for business analysis. No code or git needed.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ba-name">Name</Label>
            <Input id="ba-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Portal" autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ba-parent">Create it in</Label>
            <Input id="ba-parent" value={parent} onChange={(e) => setParent(e.target.value)} placeholder={defaultParent} className="font-mono text-xs" />
            {name.trim() && <p className="font-mono text-xs text-muted-foreground">{`${where.replace(/\/$/, "")}/${name.trim()}`}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ba-links">GitHub links (optional, one per line)</Label>
            <Textarea id="ba-links" value={links} onChange={(e) => setLinks(e.target.value)} rows={3} placeholder={"https://github.com/acme/web\nhttps://github.com/orgs/acme/projects/3\nhttps://github.com/acme/web/wiki"} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !name.trim()}>
            {busy && <Loader2Icon className="animate-spin" />} Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AddFolderDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [root, setRoot] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    try {
      const out = await baApi.add(root.trim())
      toast.success(`Added ${out.project.name}`)
      onDone()
      onOpenChange(false)
      setRoot("")
    } catch (e) {
      err(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an existing folder</DialogTitle>
          <DialogDescription>A folder with a BA .cox/, or one without .cox/ (it gets set up for business analysis).</DialogDescription>
        </DialogHeader>
        <Input value={root} onChange={(e) => setRoot(e.target.value)} placeholder="~/Desktop/SELISE/acme" className="font-mono text-xs" autoFocus />
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !root.trim()}>
            {busy && <Loader2Icon className="animate-spin" />} Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function BaProjectsPage() {
  const { projects, defaultParent, loaded, error, load } = useBaProjects()
  // Links change in config.json: the server pushes the new config, so reload when it changes.
  const links = useAppStore((s) => s.info?.config.links)
  const [creating, setCreating] = useState(false)
  const [adding, setAdding] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)
  useEffect(() => {
    void load()
  }, [load, links])
  const current = projects.find((p) => p.current)
  const others = projects.filter((p) => !p.current)
  const open = async (root: string) => {
    setOpening(root)
    try {
      await openBaProject(root)
    } catch (e) {
      err(e)
      setOpening(null)
    }
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
        <div className="flex items-center gap-2">
          <p className="text-sm text-muted-foreground">Each project is a folder with its own stories, product notes and GitHub links.</p>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <FolderPlusIcon /> Add folder
            </Button>
            <Button size="sm" onClick={() => setCreating(true)}>
              <PlusIcon /> New project
            </Button>
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {current && <CurrentProject project={current} reload={() => void load()} />}
        {loaded && !others.length && <p className="py-6 text-center text-sm text-muted-foreground">No other projects yet.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {others.map((p) => (
            <Card key={p.root} className={p.exists ? "" : "opacity-60"}>
              <CardHeader>
                <CardTitle className="truncate">{p.name}</CardTitle>
                <CardDescription className="truncate font-mono text-xs">{p.root}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1">
                  {linksOf(p).slice(0, 3).map((l) => (
                    <LinkRow key={l.url} {...l} />
                  ))}
                  {!p.exists && <p className="text-xs text-destructive">Folder or .cox/ missing</p>}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={!p.exists || !!opening} onClick={() => void open(p.root)}>
                    {opening === p.root && <Loader2Icon className="animate-spin" />} Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${p.name} from the list`}
                    onClick={() =>
                      baApi
                        .remove(p.root)
                        .then(() => {
                          toast.success(`Removed ${p.name} from the list. Its folder stays.`)
                          return load()
                        })
                        .catch(err)
                    }
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
      <NewProjectDialog open={creating} onOpenChange={setCreating} defaultParent={defaultParent} onDone={() => void load()} />
      <AddFolderDialog open={adding} onOpenChange={setAdding} onDone={() => void load()} />
    </div>
  )
}
