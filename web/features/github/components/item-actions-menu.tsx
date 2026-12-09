"use client"

import { useState } from "react"
import { ArchiveIcon, ArchiveRestoreIcon, CircleCheckBigIcon, CircleDotIcon, EllipsisIcon, FileInputIcon, Trash2Icon, UnlinkIcon } from "lucide-react"
import type { GithubItem } from "@shared"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { useBoardRepos } from "../hooks/use-board-meta"
import { archiveItem, convertToIssue, deleteIssue, editItem, removeItem } from "../lib/edit-actions"
import { ConfirmDialog } from "./confirm-dialog"

const Dlg = { None: "none", Convert: "convert", Remove: "remove", Delete: "delete" } as const
type Dlg = (typeof Dlg)[keyof typeof Dlg]

/** Close / Reopen as a button. */
export function StateButton({ item }: { item: GithubItem }) {
  const closed = item.state === "CLOSED"
  if (item.type === "DraftIssue" || item.state === "MERGED") return null
  return (
    <Button size="sm" variant="outline" onClick={() => void editItem(item.id, { state: closed ? "open" : "closed" })}>
      {closed ? <CircleDotIcon data-icon="inline-start" /> : <CircleCheckBigIcon data-icon="inline-start" />}
      {closed ? "Reopen" : "Close"}
    </Button>
  )
}

/** The "…" menu: convert, archive, remove from board, delete issue. */
export function ItemActions({ item }: { item: GithubItem }) {
  const [dialog, setDialog] = useState<Dlg>(Dlg.None)
  const draft = item.type === "DraftIssue"
  const close = () => setDialog(Dlg.None)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label="More actions">
            <EllipsisIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {draft && (
            <DropdownMenuItem onSelect={() => setDialog(Dlg.Convert)}>
              <FileInputIcon /> Convert to issue…
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => void archiveItem(item.id, !item.archived)}>
            {item.archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />} {item.archived ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDialog(Dlg.Remove)}>
            <UnlinkIcon /> Remove from board…
          </DropdownMenuItem>
          {item.type === "Issue" && (
            <DropdownMenuItem variant="destructive" onSelect={() => setDialog(Dlg.Delete)}>
              <Trash2Icon /> Delete issue…
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {dialog === Dlg.Convert && <ConvertDialog item={item} onClose={close} />}
      <ConfirmDialog
        open={dialog === Dlg.Remove}
        onOpenChange={(o) => !o && close()}
        title="Remove from the board?"
        description={
          draft
            ? "This draft only exists on the board, so it will be gone for good."
            : "The card leaves the board. The issue or pull request itself stays on GitHub."
        }
        confirmLabel="Remove from board"
        onConfirm={async () => void (await removeItem(item.id))}
      />
      <ConfirmDialog
        open={dialog === Dlg.Delete}
        onOpenChange={(o) => !o && close()}
        title="Delete this issue on GitHub?"
        description="The issue, its comments and its history are deleted from GitHub. This can't be undone, and the card leaves the board."
        requireText={item.title}
        confirmLabel="Delete issue"
        onConfirm={async () => void (await deleteIssue(item.id, item.title))}
      />
    </>
  )
}

function ConvertDialog({ item, onClose }: { item: GithubItem; onClose: () => void }) {
  const repos = useBoardRepos()
  const [repo, setRepo] = useState(repos[0] ?? "")
  const [busy, setBusy] = useState(false)
  const ok = /^[^/\s]+\/[^/\s]+$/.test(repo.trim())
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Convert to issue</DialogTitle>
          <DialogDescription>&ldquo;{item.title}&rdquo; becomes a real issue in the repository you choose.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!ok) return
            setBusy(true)
            if (await convertToIssue(item.id, repo.trim())) onClose()
            setBusy(false)
          }}
        >
          <Input list="github-convert-repos" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="acme/web" aria-label="Repository (owner/name)" autoFocus className="h-8 rounded-xl font-mono text-[13px]" />
          <datalist id="github-convert-repos">
            {repos.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ok || busy}>
              {busy ? "Converting…" : "Convert"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
