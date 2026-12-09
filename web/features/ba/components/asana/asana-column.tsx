"use client"

import { useRef, useState } from "react"
import { PlusIcon } from "lucide-react"
import type { AsanaTask } from "@shared"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { CARD_MIME, endDrag } from "@/features/github/lib/dnd"
import { AsanaCard } from "./asana-card"

interface Props {
  name: string
  tasks: AsanaTask[]
  openGid: string | null
  onOpen: (gid: string) => void
  onAdd: () => void
  /** A card was dropped here. */
  onDropTask: (gid: string) => void
}

export function AsanaColumn({ name, tasks, openGid, onOpen, onAdd, onDropTask }: Props) {
  const [over, setOver] = useState(false)
  const ref = useRef<HTMLElement>(null)
  return (
    <section
      ref={ref}
      aria-label={`${name}, ${tasks.length} tasks`}
      className={cn("flex w-[17rem] shrink-0 flex-col rounded-xl bg-sunken/50 transition-shadow", over && "ring-2 ring-brand/40")}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(CARD_MIME)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "move"
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        const gid = e.dataTransfer.getData(CARD_MIME)
        e.preventDefault()
        setOver(false)
        endDrag()
        if (gid) onDropTask(gid)
      }}
    >
      <header className="flex items-center gap-2 px-3 pt-2.5 pb-2 text-[13px]">
        <span className="truncate font-semibold">{name}</span>
        <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground tabular-nums">{tasks.length}</span>
        <Button variant="ghost" size="icon-sm" className="ml-auto size-6" aria-label={`Add a task to ${name}`} onClick={onAdd}>
          <PlusIcon />
        </Button>
      </header>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1.5 pb-1.5">
        {tasks.length === 0 ? (
          <p className="grid h-16 place-items-center rounded-xl border border-dashed text-xs text-muted-foreground">No tasks</p>
        ) : (
          tasks.map((t) => <AsanaCard key={t.gid} task={t} open={openGid === t.gid} onOpen={onOpen} />)
        )}
      </div>
    </section>
  )
}
