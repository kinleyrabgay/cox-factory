"use client"

import { useState } from "react"
import { toast } from "sonner"
import {
  BookOpenIcon,
  CircleCheckBigIcon,
  Columns3Icon,
  ExternalLinkIcon,
  FileTextIcon,
  FolderOpenIcon,
  GitBranchIcon,
  KanbanSquareIcon,
  Link2Icon,
  ListChecksIcon,
  Loader2Icon,
  MessagesSquareIcon,
  NotebookTextIcon,
  PenToolIcon,
  PlusIcon,
  ShapesIcon,
  TicketIcon,
  Trash2Icon,
} from "lucide-react"
import { LINK_GROUP_LABEL, LINK_GROUPS, LINK_KIND_IDS, LINK_KINDS, type BaLink, type LinkKind } from "@shared"
import { useAppStore } from "@/lib/store/app-store"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SettingsCard } from "@/features/settings/components/settings-card"
import { SettingsRow, SettingsRows } from "@/features/settings/components/settings-rows"
import { SettingsSection } from "@/features/settings/lib/constants"
import { baApi } from "@/features/ba/lib/ba-api"

export const LINK_ICON: Record<LinkKind, React.ComponentType<{ className?: string }>> = {
  "github-board": KanbanSquareIcon,
  "github-repo": GitBranchIcon,
  asana: CircleCheckBigIcon,
  jira: TicketIcon,
  linear: ListChecksIcon,
  trello: Columns3Icon,
  "github-wiki": BookOpenIcon,
  confluence: FileTextIcon,
  notion: NotebookTextIcon,
  google: FolderOpenIcon,
  sharepoint: FolderOpenIcon,
  figma: PenToolIcon,
  miro: ShapesIcon,
  slack: MessagesSquareIcon,
  teams: MessagesSquareIcon,
  other: Link2Icon,
}

const AUTO = "auto"
const NO_LINKS: BaLink[] = []
const err = (e: unknown) => toast.error((e as Error).message)

/** Rename a link or set its kind (a self-hosted Jira shows up as a plain link until you say so). */
function EditLink({ link }: { link: BaLink }) {
  const [label, setLabel] = useState(link.label)
  const [kind, setKind] = useState<LinkKind>(link.kind)
  const [url, setUrl] = useState(link.url)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await baApi.editLink(link.url, { label, kind, ...(url.trim() !== link.url ? { newUrl: url.trim() } : {}) })
      toast.success("Saved")
    } catch (e) {
      err(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="link-label">Name</Label>
        <Input id="link-label" value={label} onChange={(e) => setLabel(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label>Kind</Label>
        <Select value={kind} onValueChange={(v) => setKind(v as LinkKind)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LINK_KIND_IDS.map((k) => (
              <SelectItem key={k} value={k}>
                {LINK_KINDS[k].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="link-url">URL</Label>
        <Input id="link-url" value={url} onChange={(e) => setUrl(e.target.value)} className="font-mono text-xs" spellCheck={false} />
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ExternalLinkIcon className="size-3" /> Open
        </a>
      </div>
      <div className="flex gap-2">
        <Button onClick={() => void save()} disabled={busy || !label.trim() || !url.trim()}>
          {busy && <Loader2Icon className="animate-spin" />} Save
        </Button>
        <Button variant="ghost" className="tone-danger tone-text ml-auto" onClick={() => baApi.unlink(link.url).catch(err)}>
          <Trash2Icon /> Remove
        </Button>
      </div>
    </div>
  )
}

/** Paste a URL; Cox works out what it is. Pick a kind only for hosts it can't tell (a self-hosted Jira). */
function AddLink() {
  const [url, setUrl] = useState("")
  const [kind, setKind] = useState<string>(AUTO)
  const [busy, setBusy] = useState(false)
  const add = async () => {
    setBusy(true)
    try {
      const out = await baApi.link(url.trim(), kind === AUTO ? undefined : (kind as LinkKind))
      if (out.boardError) toast.warning(`Linked, but the board didn't connect: ${out.boardError}`)
      else if (out.added.length) toast.success(`Linked ${out.added.map((l) => l.label).join(", ")}`)
      else toast.message("Already linked.")
      setUrl("")
      setKind(AUTO)
    } catch (e) {
      err(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault()
        if (url.trim()) void add()
      }}
    >
      <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a link: GitHub board, wiki, Asana, Jira, Figma, Slack…" aria-label="Link URL" className="flex-1" />
      <Select value={kind} onValueChange={setKind}>
        <SelectTrigger className="sm:w-44" aria-label="Kind">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={AUTO}>Detect from URL</SelectItem>
          {LINK_KIND_IDS.map((k) => (
            <SelectItem key={k} value={k}>
              {LINK_KINDS[k].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="submit" disabled={busy || !url.trim()}>
        {busy ? <Loader2Icon className="animate-spin" /> : <PlusIcon />} Add
      </Button>
    </form>
  )
}

/** Settings → Links: where this project's work lives, grouped. Saved in .cox/config.json, shared with the team. */
export function LinksSection() {
  const links = useAppStore((s) => s.info?.config.links) ?? NO_LINKS
  return (
    <SettingsCard id={SettingsSection.Links} bare>
      <div className="space-y-6">
        <AddLink />
        {links.length === 0 && (
          <p className="px-1 text-sm text-muted-foreground">
            Nothing linked yet. Start with the GitHub Projects board stories go to, then the wiki and the tools your client uses (Asana, Jira, Confluence, Figma…).
          </p>
        )}
        {LINK_GROUPS.map((g) => {
          const mine = links.filter((l) => LINK_KINDS[l.kind].group === g)
          if (!mine.length) return null
          return (
            <SettingsRows key={g} title={LINK_GROUP_LABEL[g]}>
              {mine.map((l) => {
                const Icon = LINK_ICON[l.kind]
                return (
                  <SettingsRow
                    key={l.url}
                    icon={<Icon className="size-4 text-muted-foreground" />}
                    label={l.label}
                    hint={
                      <span className="flex min-w-0 items-center gap-1">
                        <span className="shrink-0">{LINK_KINDS[l.kind].label}</span>
                        <span className="truncate">· {l.url.replace(/^https?:\/\//, "")}</span>
                      </span>
                    }
                    value={
                      <a href={l.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="grid size-7 place-items-center rounded-md hover:bg-accent hover:text-foreground" aria-label={`Open ${l.label}`}>
                        <ExternalLinkIcon className="size-4" />
                      </a>
                    }
                    inline
                    sheet={{ title: l.label, description: LINK_KINDS[l.kind].label, content: <EditLink link={l} /> }}
                  />
                )
              })}
            </SettingsRows>
          )
        })}
      </div>
    </SettingsCard>
  )
}
