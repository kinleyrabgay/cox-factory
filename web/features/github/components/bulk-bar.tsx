"use client"

import { useState } from "react"
import { ArchiveIcon, ArrowRightIcon, ColumnsIcon, TagIcon, Trash2Icon, UserRoundIcon, XIcon } from "lucide-react"
import type { GithubItem } from "@shared"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { useBoardUsers } from "../hooks/use-board-meta"
import { bulkEdit } from "../lib/edit-actions"
import { clearSelection, useGithubStore } from "../lib/github-store"
import { ConfirmDialog } from "./confirm-dialog"

const Ask = { None: "none", AddLabel: "addLabel", RemoveLabel: "removeLabel", Remove: "remove" } as const
type Ask = (typeof Ask)[keyof typeof Ask]

/** Floating bar while cards are selected: move, label, assign, archive, remove, and the hand-off. */
export function BulkBar({ picked, onHandoff }: { picked: GithubItem[]; onHandoff: () => void }) {
  const columns = useGithubStore((s) => s.project?.columns)
  const users = useBoardUsers()
  const [ask, setAsk] = useState<Ask>(Ask.None)
  const [busy, setBusy] = useState(false)
  if (!picked.length) return null
  const ids = picked.map((p) => p.id)
  const n = picked.length
  const run = async (verb: string, input: Parameters<typeof bulkEdit>[0]) => {
    setBusy(true)
    const failed = await bulkEdit(input, verb)
    setBusy(false)
    // Keep only the failed cards selected, so a retry is one click.
    if (failed) useGithubStore.setState({ selected: failed })
  }
  const labelsOnPicked = [...new Set(picked.flatMap((p) => p.labels.map((l) => l.name)))].sort()

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex justify-center px-4">
      <div
        role="toolbar"
        aria-label="Selection"
        className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-3xl border bg-popover py-1.5 pr-1.5 pl-4 text-sm shadow-lg animate-in fade-in-0 slide-in-from-bottom-2"
      >
        <span className="font-semibold tabular-nums">{n}</span>
        <span className="mr-1 text-muted-foreground">{n === 1 ? "card" : "cards"} selected</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" disabled={busy}>
              <ColumnsIcon data-icon="inline-start" /> Move
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top">
            <DropdownMenuLabel>Move to column</DropdownMenuLabel>
            {(columns ?? []).map((c) => (
              <DropdownMenuItem key={c.id} onSelect={() => void run("Moved", { itemIds: ids, column: c.id })}>
                {c.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" disabled={busy}>
              <TagIcon data-icon="inline-start" /> Labels
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top">
            <DropdownMenuItem onSelect={() => setAsk(Ask.AddLabel)}>Add label…</DropdownMenuItem>
            <DropdownMenuItem disabled={!labelsOnPicked.length} onSelect={() => setAsk(Ask.RemoveLabel)}>
              Remove label…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" disabled={busy}>
              <UserRoundIcon data-icon="inline-start" /> Assign
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="max-h-72 overflow-y-auto">
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Assign…</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                {users.map((u) => (
                  <DropdownMenuItem key={u.login} onSelect={() => void run("Assigned", { itemIds: ids, edit: { addAssignees: [u.login] } })}>
                    {u.login}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Unassign…</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                {users.map((u) => (
                  <DropdownMenuItem key={u.login} onSelect={() => void run("Unassigned", { itemIds: ids, edit: { removeAssignees: [u.login] } })}>
                    {u.login}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run("Archived", { itemIds: ids, archive: true })}>
          <ArchiveIcon data-icon="inline-start" /> Archive
        </Button>
        <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => setAsk(Ask.Remove)}>
          <Trash2Icon data-icon="inline-start" /> Remove
        </Button>
        <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={clearSelection}>
          <XIcon data-icon="inline-start" /> Clear
        </Button>
        <Button size="sm" className="rounded-full" onClick={onHandoff}>
          Hand off <ArrowRightIcon data-icon="inline-end" />
        </Button>
      </div>

      {ask === Ask.AddLabel && (
        <LabelAsk
          title="Add a label"
          existing={[]}
          onClose={() => setAsk(Ask.None)}
          onPick={(name) => run("Labelled", { itemIds: ids, edit: { addLabels: [name] } })}
        />
      )}
      {ask === Ask.RemoveLabel && (
        <LabelAsk
          title="Remove a label"
          existing={labelsOnPicked}
          onClose={() => setAsk(Ask.None)}
          onPick={(name) => run("Unlabelled", { itemIds: ids, edit: { removeLabels: [name] } })}
        />
      )}
      <ConfirmDialog
        open={ask === Ask.Remove}
        onOpenChange={(o) => !o && setAsk(Ask.None)}
        title={`Remove ${n} ${n === 1 ? "card" : "cards"} from the board?`}
        description="Issues and pull requests stay on GitHub. Drafts exist only on the board, so they are gone for good."
        confirmLabel={`Remove ${n} ${n === 1 ? "card" : "cards"}`}
        onConfirm={() => run("Removed", { itemIds: ids, remove: true })}
      />
    </div>
  )
}

/** Ask for a label name (new, or one from the picked cards). */
function LabelAsk({ title, existing, onClose, onPick }: { title: string; existing: string[]; onClose: () => void; onPick: (name: string) => Promise<void> }) {
  const [name, setName] = useState("")
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Applies to every selected card that lives in a repository. Drafts are skipped and reported.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim()) return
            onClose()
            await onPick(name.trim())
          }}
        >
          <Input list="github-bulk-labels" value={name} onChange={(e) => setName(e.target.value)} placeholder="Label name" aria-label="Label name" autoFocus className="h-8 rounded-xl text-[13px]" />
          <datalist id="github-bulk-labels">
            {existing.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              Apply
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
