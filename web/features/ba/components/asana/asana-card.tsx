"use client"

import { memo } from "react"
import { CalendarIcon } from "lucide-react"
import type { AsanaTask } from "@shared"
import { cn } from "@/lib/utils"
import { CARD_MIME, endDrag, startDrag } from "@/features/github/lib/dnd"
import { formatDue, initials, isOverdue } from "@/features/ba/lib/asana-api"

const MAX_TAGS = 3

export const AsanaCard = memo(function AsanaCard({ task, open, onOpen }: { task: AsanaTask; open: boolean; onOpen: (gid: string) => void }) {
  const overdue = isOverdue(task)
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      data-card-id={task.gid}
      onDragStart={(e) => {
        e.dataTransfer.setData(CARD_MIME, task.gid)
        e.dataTransfer.effectAllowed = "move"
        startDrag(task.gid)
      }}
      onDragEnd={endDrag}
      onClick={() => onOpen(task.gid)}
      onKeyDown={(e) => e.key === "Enter" && onOpen(task.gid)}
      aria-label={task.name}
      className={cn(
        "cursor-pointer rounded-lg border bg-card px-2.5 py-2 text-[13px] transition-[border-color,box-shadow] outline-none hover:border-foreground/20 hover:shadow-xs focus-visible:ring-2 focus-visible:ring-ring/60",
        open && "border-foreground/25 shadow-xs",
        task.completed && "opacity-60"
      )}
    >
      <p className={cn("line-clamp-3 leading-snug font-medium text-foreground/90", task.completed && "line-through")}>{task.name}</p>
      {task.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {task.tags.slice(0, MAX_TAGS).map((t) => (
            <span key={t} className="rounded-full border bg-sunken px-1.5 text-[11px] text-muted-foreground">
              {t}
            </span>
          ))}
          {task.tags.length > MAX_TAGS && <span className="self-center text-xs text-muted-foreground">+{task.tags.length - MAX_TAGS}</span>}
        </div>
      )}
      {(task.dueOn || task.assignee) && (
        <div className="mt-2 flex items-center gap-2 text-[11.5px] text-muted-foreground">
          {task.dueOn && (
            <span className={cn("flex items-center gap-1", overdue && "font-medium text-danger-ink")} title={overdue ? "Overdue" : "Due"}>
              <CalendarIcon className="size-3" /> {formatDue(task.dueOn)}
            </span>
          )}
          {task.assignee && (
            <span className="ml-auto flex items-center gap-1 truncate" title={task.assignee.name}>
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold text-foreground/80">{initials(task.assignee.name)}</span>
            </span>
          )}
        </div>
      )}
    </div>
  )
})
