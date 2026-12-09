"use client"

import { DatePicker } from "@/components/kit/date-picker"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { CheckIcon, ExternalLinkIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react"
import type { AsanaProject, AsanaTask, AsanaTaskDetail } from "@shared"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToneBadge } from "@/components/kit/badge"
import { ConfirmDialog } from "@/features/github/components/confirm-dialog"
import { asanaApi, isOverdue, useAsanaStore, type TaskChange } from "@/features/ba/lib/asana-api"

const NO_SECTION = "__none"

/** The open task: editable fields, comments, complete/reopen and delete. */
export function AsanaInspector({ gid, project, onClose }: { gid: string; project: AsanaProject | undefined; onClose: () => void }) {
  const [detail, setDetail] = useState<AsanaTaskDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [notes, setNotes] = useState("")
  const [assignee, setAssignee] = useState("")
  const [comment, setComment] = useState("")
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  const fill = (d: AsanaTaskDetail) => {
    setDetail(d)
    setName(d.name)
    setNotes(d.notes)
    setAssignee(d.assignee?.email ?? d.assignee?.name ?? "")
  }

  useEffect(() => {
    let live = true
    asanaApi
      .task(gid)
      .then((d) => live && fill(d))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [gid])

  /** Send a change; merge the reply into the open task and the board. */
  const apply = async (change: TaskChange, ok?: string) => {
    if (!detail || busy) return
    setBusy(true)
    try {
      const t: AsanaTask = await asanaApi.update(gid, change)
      const next = { ...detail, ...t }
      setDetail(next)
      setName(next.name)
      setNotes(next.notes)
      setAssignee(next.assignee?.email ?? next.assignee?.name ?? "")
      if (t.completed && !useAsanaStore.getState().showCompleted) useAsanaStore.getState().drop(gid)
      else useAsanaStore.getState().patch(t)
      if (ok) toast.success(ok)
    } catch (e) {
      toast.error("Couldn't save", { description: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const addComment = async () => {
    if (!comment.trim() || busy) return
    setBusy(true)
    try {
      await asanaApi.comment(gid, comment.trim())
      setComment("")
      fill(await asanaApi.task(gid))
    } catch (e) {
      toast.error("Couldn't comment", { description: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b px-3">
      <span className="truncate text-sm font-medium">{detail?.name ?? "Task"}</span>
      <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close" onClick={onClose}>
        <XIcon />
      </Button>
    </div>
  )

  if (error || !detail)
    return (
      <>
        {header}
        <p className="p-4 text-[13px] text-muted-foreground">{error ?? "Loading…"}</p>
      </>
    )

  const textDirty = name.trim() !== detail.name || notes !== detail.notes
  const sections = project?.sections ?? []
  const overdue = isOverdue(detail)

  return (
    <>
      {header}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-[13px]">
        <div className="flex flex-wrap items-center gap-2">
          {detail.completed ? <ToneBadge tone="success">Completed</ToneBadge> : overdue ? <ToneBadge tone="danger">Overdue</ToneBadge> : <ToneBadge tone="neutral">Open</ToneBadge>}
          <Button size="xs" variant="outline" disabled={busy} onClick={() => void apply({ completed: !detail.completed }, detail.completed ? "Reopened" : "Completed")}>
            {detail.completed ? <RotateCcwIcon data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
            {detail.completed ? "Reopen" : "Complete"}
          </Button>
          {detail.url && (
            <a href={detail.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs text-brand-ink underline underline-offset-2">
              Open in Asana <ExternalLinkIcon className="size-3" />
            </a>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ai-name" className="text-xs">Name</Label>
          <Input id="ai-name" value={name} onChange={(e) => setName(e.target.value)} className="h-8 rounded-xl text-[13px]" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ai-notes" className="text-xs">Notes</Label>
          <Textarea id="ai-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={6} className="rounded-xl text-[13px]" />
        </div>
        {textDirty && (
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !name.trim()} onClick={() => void apply({ name: name.trim(), notes }, "Saved")}>Save</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => (setName(detail.name), setNotes(detail.notes))}>Cancel</Button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Section</Label>
            <Select value={detail.section?.gid ?? NO_SECTION} onValueChange={(v) => v !== NO_SECTION && void apply({ section: v, project: project?.gid }, "Moved")} disabled={busy || sections.length === 0}>
              <SelectTrigger size="sm" className="w-full text-[13px]"><SelectValue placeholder="No section" /></SelectTrigger>
              <SelectContent>
                {!detail.section && <SelectItem value={NO_SECTION}>No section</SelectItem>}
                {sections.map((s) => <SelectItem key={s.gid} value={s.gid}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ai-due" className="text-xs">Due</Label>
            <div className="flex gap-1">
              <DatePicker id="ai-due" value={detail.dueOn ?? null} disabled={busy} onChange={(d) => void apply({ dueOn: d })} placeholder="No due date" className="text-[13px]" />
              {detail.dueOn && <Button variant="ghost" size="icon-sm" aria-label="Clear due date" disabled={busy} onClick={() => void apply({ dueOn: null })}><XIcon /></Button>}
            </div>
          </div>
        </div>
        <form
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            void apply({ assignee: assignee.trim() || null })
          }}
        >
          <Label htmlFor="ai-who" className="text-xs">Assignee</Label>
          <div className="flex gap-1">
            <Input id="ai-who" value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="me, email or name" className="h-8 rounded-xl text-[13px]" />
            <Button type="submit" size="sm" variant="outline" disabled={busy || assignee.trim() === (detail.assignee?.email ?? detail.assignee?.name ?? "")}>Set</Button>
          </div>
        </form>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-muted-foreground">Comments ({detail.comments.length})</h3>
          {detail.comments.map((c, i) => (
            <div key={i} className="rounded-lg border bg-card px-2.5 py-2">
              <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                <span className="font-medium text-foreground/80">{c.author}</span>
                <span>{new Date(c.createdAt).toLocaleString()}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap">{c.text}</p>
            </div>
          ))}
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder="Add a comment…" aria-label="New comment" className="rounded-xl text-[13px]" />
          <Button size="sm" variant="outline" disabled={busy || !comment.trim()} onClick={() => void addComment()}>Comment</Button>
        </div>

        <div className="border-t pt-3">
          <Button size="sm" variant="ghost" className="text-danger-ink" onClick={() => setConfirm(true)}>
            <Trash2Icon data-icon="inline-start" /> Delete task
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this task?"
        description={<>“{detail.name}” is deleted from Asana for everyone. This can&apos;t be undone.</>}
        confirmLabel="Delete"
        onConfirm={async () => {
          try {
            await asanaApi.remove(gid)
            useAsanaStore.getState().drop(gid)
            toast.success("Task deleted")
            onClose()
          } catch (e) {
            toast.error("Couldn't delete", { description: (e as Error).message })
          }
        }}
      />
    </>
  )
}
