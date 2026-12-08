"use client"

import { useCallback, useState } from "react"
import { PlusIcon } from "lucide-react"
import { toast } from "sonner"
import type { Task, TaskStatus } from "@shared"
import { cn } from "@/lib/utils"
import { DragType } from "@/lib/constants"
import { taskApi } from "@/lib/api/endpoints"
import { orderForDrop } from "../lib/reorder"
import { TaskCard } from "./task-card"
import { ToneDot } from "@/components/kit/badge"
import { Button } from "@/components/ui/button"
import type { Tone } from "@/components/kit/tone"

/** Kanban column. Dropping a card moves it here, at the position under the cursor. */
export function TaskColumn({
  status,
  label,
  hint,
  tone,
  tasks,
  onAdd,
}: {
  status: TaskStatus
  label: string
  hint?: string
  tone: Tone
  tasks: Task[]
  /** Shows a "+" in the header (the To do column jumps to the quick-add box). */
  onAdd?: () => void
}) {
  const [over, setOver] = useState(false)
  /** Card id the dragged card would be inserted before; null = end of column. */
  const [before, setBefore] = useState<string | null>(null)

  const onHover = useCallback(
    (id: string, after: boolean) => {
      const i = tasks.findIndex((t) => t.id === id)
      setBefore(after ? (tasks[i + 1]?.id ?? null) : id)
    },
    [tasks]
  )

  const reset = () => {
    setOver(false)
    setBefore(null)
  }

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DragType.Task)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "move"
        if (!over) setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) reset()
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(DragType.Task)
        const target = before
        reset()
        if (!id || target === id) return
        taskApi
          .update(id, { status, order: orderForDrop(tasks, id, target) })
          .catch((err: Error) => toast.error(err.message))
      }}
      aria-label={`${label}: ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`}
      role="region"
      className={cn(
        "flex min-h-0 w-64 shrink-0 flex-col rounded-xl border border-transparent bg-sunken transition-colors",
        over && "border-brand/40 bg-brand/5"
      )}
    >
      <div className="flex h-10 items-center gap-2 px-3">
        <ToneDot tone={tone} />
        <span className="text-[13px] font-medium">{label}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{tasks.length}</span>
        {hint && <span className="truncate text-xs text-muted-foreground">· {hint}</span>}
        {onAdd && (
          <Button variant="ghost" size="icon-xs" className="ml-auto text-muted-foreground" onClick={onAdd} aria-label={`Add a task to ${label}`}>
            <PlusIcon />
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1.5 pb-1.5">
        {tasks.map((t) => (
          <TaskCard
            key={t.id}
            task={t}
            dropBefore={over && before === t.id}
            onHover={onHover}
          />
        ))}
        {over && before === null && tasks.length > 0 && (
          <div className="mx-1 h-0.5 rounded-full bg-brand" />
        )}
        {!tasks.length && (
          <div
            className={cn(
              "grid h-16 place-items-center rounded-lg border border-dashed text-xs text-muted-foreground",
              over && "border-brand/50 text-foreground"
            )}
          >
            {over ? "Drop here" : "Nothing here"}
          </div>
        )}
      </div>
    </div>
  )
}
