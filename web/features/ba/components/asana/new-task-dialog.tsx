"use client"

import { DatePicker } from "@/components/kit/date-picker"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { asanaApi, useAsanaStore } from "@/features/ba/lib/asana-api"

interface Props {
  project: string
  /** Section name (null = closed). */
  section: string | null
  onClose: () => void
}

export function NewTaskDialog({ project, section, onClose }: Props) {
  const [name, setName] = useState("")
  const [assignee, setAssignee] = useState("")
  const [dueOn, setDueOn] = useState("")
  const [busy, setBusy] = useState(false)
  const reset = () => {
    setName("")
    setAssignee("")
    setDueOn("")
  }
  const submit = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      const task = await asanaApi.create({
        name: name.trim(),
        project,
        ...(section ? { section } : {}),
        ...(assignee.trim() ? { assignee: assignee.trim() } : {}),
        ...(dueOn ? { dueOn } : {}),
      })
      useAsanaStore.getState().add(task)
      toast.success("Task created")
      reset()
      onClose()
    } catch (e) {
      toast.error("Couldn't create the task", { description: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={section !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{section ? `New task in ${section}` : "New task"}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="at-name" className="text-xs">Name</Label>
            <Input id="at-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} className="h-8 rounded-xl text-[13px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="at-who" className="text-xs">Assignee</Label>
              <Input id="at-who" value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="me, email or name" className="h-8 rounded-xl text-[13px]" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="at-due" className="text-xs">Due</Label>
              <DatePicker id="at-due" value={dueOn || null} onChange={(d) => setDueOn(d ?? "")} placeholder="No due date" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" size="sm" disabled={!name.trim() || busy}>{busy ? "Creating…" : "Create"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
