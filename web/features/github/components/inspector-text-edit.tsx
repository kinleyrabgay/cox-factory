"use client"

import { useState } from "react"
import { PencilIcon } from "lucide-react"
import type { GithubItem } from "@shared"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { editItem } from "../lib/edit-actions"
import { PeopleTextarea } from "./people-textarea"
import { GhMarkdown } from "./rich-markdown"

/** The card's title as a row you can click to rename. */
export function TitleEdit({ item }: { item: GithubItem }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const save = async () => {
    const title = (draft ?? "").trim()
    if (!title || title === item.title) return setDraft(null)
    setSaving(true)
    if (await editItem(item.id, { title })) setDraft(null)
    setSaving(false)
  }
  if (draft === null) {
    return (
      <div className="group flex items-start gap-2">
        <h2 className="min-w-0 flex-1 text-xl leading-snug font-semibold tracking-tight text-balance break-words">{item.title}</h2>
        <Button size="icon-xs" variant="ghost" aria-label="Edit title" className="mt-0.5 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setDraft(item.title)}>
          <PencilIcon />
        </Button>
      </div>
    )
  }
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <Input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setDraft(null)} aria-label="Title" className="h-9 rounded-xl text-base font-semibold" />
      <Button type="submit" size="sm" disabled={saving || !draft.trim()}>
        Save
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
        Cancel
      </Button>
    </form>
  )
}

/** Description: rendered markdown, with Edit → textarea → Save / Cancel. */
export function BodyEdit({ item, body }: { item: GithubItem; body: string | undefined }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  if (body === undefined) {
    return (
      <div className="space-y-2 rounded-xl border p-4">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-full" />
      </div>
    )
  }
  if (draft === null) {
    return (
      <div className="group relative rounded-xl border p-4">
        <Button size="xs" variant="ghost" className="absolute top-2 right-2 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setDraft(body)}>
          <PencilIcon data-icon="inline-start" /> Edit
        </Button>
        {body.trim() ? <GhMarkdown text={body} /> : <p className="text-sm text-muted-foreground">No description.</p>}
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <PeopleTextarea repo={item.repo} autoFocus value={draft} onChange={setDraft} aria-label="Description (markdown)" className="max-h-96 min-h-32 rounded-xl text-[13px]" />
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={() => setDraft(null)} disabled={saving}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={saving || draft === body}
          onClick={async () => {
            setSaving(true)
            if (await editItem(item.id, { body: draft })) setDraft(null)
            setSaving(false)
          }}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  )
}
