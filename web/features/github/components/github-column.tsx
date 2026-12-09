"use client"

import { useRef, useState } from "react"
import type { Goal, GithubField } from "@shared"
import { cn } from "@/lib/utils"
import { NO_STATUS, OPTION_COLORS } from "../constants"
import { CARD_MIME, dropTarget, endDrag } from "../lib/dnd"
import { moveItem } from "../lib/edit-actions"
import type { ColumnView } from "../lib/board-view"
import { GithubCard } from "./github-card"

interface Props {
  view: ColumnView
  collapsed: boolean
  selected: Set<string>
  openId: string | null
  goalFor: (itemId: string) => Goal | undefined
  showRepo: boolean
  dueField?: GithubField
  onToggle: (id: string, range: boolean) => void
  onOpen: (id: string) => void
}

/** One Status column. Empty columns can collapse to a slim strip. */
export function GithubColumn({ view, collapsed, selected, openId, goalFor, showRepo, dueField, onToggle, onOpen }: Props) {
  const { column, items } = view
  const color = OPTION_COLORS[column.color ?? "GRAY"] ?? OPTION_COLORS.GRAY
  const listRef = useRef<HTMLDivElement>(null)
  /** While a card is dragged over: the card it would land after (null = top of the column). */
  const [dropAfter, setDropAfter] = useState<string | null | undefined>(undefined)
  const droppable = column.id !== NO_STATUS

  if (collapsed) {
    return (
      <div
        className="flex h-fit w-9 shrink-0 flex-col items-center gap-2 rounded-xl border border-dashed bg-sunken/40 py-3 text-xs text-muted-foreground"
        aria-label={`${column.name}, empty`}
      >
        <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />
        <span className="tabular-nums">0</span>
        <span className="[writing-mode:vertical-rl]">{column.name}</span>
      </div>
    )
  }

  return (
    <section
      className={cn("flex w-[300px] shrink-0 flex-col rounded-xl bg-sunken/60 transition-shadow", dropAfter !== undefined && "ring-2 ring-brand/40")}
      onDragOver={(e) => {
        if (!droppable || !e.dataTransfer.types.includes(CARD_MIME)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "move"
        setDropAfter(dropTarget(listRef.current, e.clientY))
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropAfter(undefined)
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(CARD_MIME)
        const after = dropTarget(listRef.current, e.clientY)
        e.preventDefault()
        setDropAfter(undefined)
        endDrag()
        if (id) void moveItem(id, column.id, after)
      }}
      aria-label={`${column.name}, ${items.length} cards`}>
      <header className="sticky top-0 z-10 flex items-center gap-2 rounded-t-xl bg-sunken px-3 pt-2.5 pb-2 text-[13px]">
        <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
        <span className="truncate font-semibold">{column.name}</span>
        <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground tabular-nums">{items.length}</span>
      </header>
      <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2 [scrollbar-color:transparent_transparent] [scrollbar-width:thin] hover:[scrollbar-color:var(--border)_transparent]">
        {dropAfter === null && items.length > 0 && <DropLine />}
        {items.length === 0 ? (
          <p className="grid h-12 place-items-center rounded-lg border border-dashed text-xs text-muted-foreground">No cards</p>
        ) : (
          items.map((item) => (
            <div key={item.id} className="space-y-2">
              {dropAfter === item.id && <DropLine />}
            <GithubCard
              item={item}
              selected={selected.has(item.id)}
              selecting={selected.size > 0}
              open={openId === item.id}
              goal={goalFor(item.id)}
              showRepo={showRepo}
              dueField={dueField}
              onToggle={onToggle}
              onOpen={onOpen}
            />
            </div>
          ))
        )}
      </div>
    </section>
  )
}

const DropLine = () => <div className="h-0.5 rounded-full bg-brand" aria-hidden />
