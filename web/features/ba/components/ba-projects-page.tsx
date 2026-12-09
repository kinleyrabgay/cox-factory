"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { FolderPlusIcon, Loader2Icon, PlusIcon, SettingsIcon, Trash2Icon } from "lucide-react"
import { LINK_KINDS, type BaProject } from "@shared"
import { cn } from "@/lib/utils"
import { useAppStore } from "@/lib/store/app-store"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { baApi, openBaProject, useBaProjects } from "@/features/ba/lib/ba-api"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"
import { LINK_ICON } from "./links-section"

const err = (e: unknown) => toast.error((e as Error).message)

function ProjectLinks({ project }: { project: BaProject }) {
  if (!project.links.length) return <p className="text-xs text-muted-foreground">No links yet</p>
  return (
    <div className="flex flex-wrap gap-1.5">
      {project.links.slice(0, 6).map((l) => {
        const Icon = LINK_ICON[l.kind]
        return (
          <a key={l.url} href={l.url} target="_blank" rel="noreferrer" title={`${LINK_KINDS[l.kind].label}: ${l.url}`} className="inline-flex max-w-40 items-center gap-1 rounded-full border bg-surface px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground">
            <Icon className="size-3 shrink-0" />
            <span className="truncate">{l.label}</span>
          </a>
        )
      })}
      {project.links.length > 6 && <span className="px-1 text-xs text-muted-foreground">+{project.links.length - 6}</span>}
    </div>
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
        <Input value={root} onChange={(e) => setRoot(e.target.value)} placeholder="~/Desktop/clients/acme" className="font-mono text-xs" autoFocus />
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

/** All BA projects: open one, add or create one. Each project's links are edited in its Settings → Links. */
export function BaProjectsPage() {
  const { projects, defaultParent, loaded, error, load } = useBaProjects()
  const parts = useBaStore((s) => s.parts)
  const go = useBaStore((s) => s.go)
  const links = useAppStore((s) => s.info?.config.links)
  const [adding, setAdding] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)
  // `#/ba/projects/new` (the rail's +) opens the new-project dialog.
  const creating = parts[0] === "new"
  const setCreating = (v: boolean) => go(BaView.Projects, v ? ["new"] : [])
  useEffect(() => {
    void load()
  }, [load, links])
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
    <div className="absolute inset-0 overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-5 px-6 py-8 pb-24">
        <header className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold tracking-tight">All projects</h2>
            <p className="text-sm text-muted-foreground">Each project is a folder with its own stories, product notes and links.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <FolderPlusIcon /> Add folder
          </Button>
          <Button size="sm" onClick={() => setCreating(true)}>
            <PlusIcon /> New project
          </Button>
        </header>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {loaded && !projects.length && <p className="py-10 text-center text-sm text-muted-foreground">No projects yet.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {projects.map((p) => (
            <Card key={p.root} className={cn("gap-3", !p.exists && "opacity-60", p.current && "ring-1 ring-brand/40")}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 truncate">
                  <span className="truncate">{p.name}</span>
                  {p.current && <Badge variant="secondary">open</Badge>}
                </CardTitle>
                <CardDescription className="truncate font-mono text-xs" title={p.root}>
                  {p.root.replace(/^\/Users\/[^/]+/, "~")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {p.exists ? <ProjectLinks project={p} /> : <p className="text-xs text-destructive">Folder or .cox/ missing</p>}
                <div className="flex gap-2">
                  {p.current ? (
                    <Button size="sm" variant="outline" onClick={() => go(BaView.Settings)}>
                      <SettingsIcon /> Links and settings
                    </Button>
                  ) : (
                    <Button size="sm" disabled={!p.exists || !!opening} onClick={() => void open(p.root)}>
                      {opening === p.root && <Loader2Icon className="animate-spin" />} Open
                    </Button>
                  )}
                  {!p.current && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      aria-label={`Remove ${p.name} from the list`}
                      title="Remove from the list (the folder stays)"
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
                  )}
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
