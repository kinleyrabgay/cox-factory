"use client"

/* eslint-disable @next/next/no-img-element -- static export: avatars are remote GitHub images */
import { useState } from "react"
import { PencilIcon, Trash2Icon } from "lucide-react"
import type { GithubComment } from "@shared"
import { timeAgo } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "./confirm-dialog"
import { GhMarkdown } from "./rich-markdown"
import { PeopleTextarea } from "./people-textarea"
import { addComment, deleteComment, editComment } from "../lib/edit-actions"

/** Comments: newest last, with edit / delete on your own, and a box to add one. */
export function CommentList({ itemId, repo, comments }: { itemId: string; repo?: string; comments: GithubComment[] }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [deleting, setDeleting] = useState<GithubComment | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-4">
      <ol className="space-y-4">
        {comments.map((c, i) => (
          <li key={c.id ?? i} className="flex gap-3">
            <img src={`https://github.com/${encodeURIComponent(c.author)}.png?size=64`} alt="" className="mt-0.5 size-7 shrink-0 rounded-full border bg-muted" />
            <div className="min-w-0 flex-1 rounded-xl border">
              <div className="flex items-center gap-2 rounded-t-xl border-b bg-sunken/60 px-3 py-1.5 text-xs">
                <span className="font-medium">{c.author}</span>
                <span className="text-muted-foreground" title={new Date(c.createdAt).toLocaleString()}>
                  {timeAgo(Date.parse(c.createdAt))}
                </span>
                {c.canEdit && c.id && editing !== c.id && (
                  <span className="ml-auto flex gap-0.5">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label="Edit comment"
                      onClick={() => {
                        setEditing(c.id!)
                        setDraft(c.body)
                      }}
                    >
                      <PencilIcon />
                    </Button>
                    <Button size="icon-xs" variant="ghost" aria-label="Delete comment" onClick={() => setDeleting(c)}>
                      <Trash2Icon />
                    </Button>
                  </span>
                )}
              </div>
              <div className="px-3 py-2.5">
                {editing === c.id && c.id ? (
                  <div className="space-y-2">
                    <PeopleTextarea repo={repo} autoFocus value={draft} onChange={setDraft} aria-label="Edit comment" className="max-h-64 min-h-20 rounded-xl text-[13px]" />
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy || !draft.trim() || draft === c.body}
                        onClick={async () => {
                          setBusy(true)
                          if (await editComment(itemId, c.id!, draft)) setEditing(null)
                          setBusy(false)
                        }}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <GhMarkdown text={c.body} />
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <NewComment itemId={itemId} repo={repo} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this comment?"
        description="It is removed from GitHub and can't be restored."
        confirmLabel="Delete comment"
        onConfirm={async () => {
          if (deleting?.id) await deleteComment(itemId, deleting.id)
        }}
      />
    </div>
  )
}

function NewComment({ itemId, repo }: { itemId: string; repo?: string }) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-2">
      <PeopleTextarea
        repo={repo}
        value={text}
        onChange={setText}
        placeholder="Leave a comment. @ mentions someone (markdown)"
        aria-label="New comment"
        className="max-h-64 min-h-16 rounded-xl text-[13px]"
      />
      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={busy || !text.trim()}
          onClick={async () => {
            setBusy(true)
            if (await addComment(itemId, text.trim())) setText("")
            setBusy(false)
          }}
        >
          {busy ? "Posting…" : "Comment"}
        </Button>
      </div>
    </div>
  )
}
