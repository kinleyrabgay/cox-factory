"use client"

import type { Goal } from "@shared"
import { OPTION_COLORS } from "../constants"
import type { ColumnView } from "../lib/board-view"
import { GithubCard } from "./github-card"

interface Props {
  view: ColumnView
  collapsed: boolean
  selected: Set<string>
  openId: string | null
  goalFor: (itemId: string) => Goal | undefined
  onToggle: (id: string, range: boolean) => void
  onOpen: (id: string) => void
}

/** One Status column. Empty columns can collapse to a slim strip. */
export function GithubColumn({ view, collapsed, selected, openId, goalFor, onToggle, onOpen }: Props) {
  const { column, items } = view
  const color = OPTION_COLORS[column.color ?? "GRAY"] ?? OPTION_COLORS.GRAY

  if (collapsed) {
    return (
      <div
        className="flex w-9 shrink-0 flex-col items-center gap-2 rounded-xl border border-dashed bg-sunken/40 py-3 text-xs text-muted-foreground"
        aria-label={`${column.name}, empty`}
      >
        <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />
        <span className="tabular-nums">0</span>
        <span className="[writing-mode:vertical-rl]">{column.name}</span>
      </div>
    )
  }

  return (
    <section className="flex w-[17rem] shrink-0 flex-col rounded-xl bg-sunken/50" aria-label={`${column.name}, ${items.length} cards`}>
      <header className="flex items-center gap-2 px-3 pt-2.5 pb-2 text-[13px]">
        <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
        <span className="truncate font-semibold">{column.name}</span>
        <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground tabular-nums">{items.length}</span>
      </header>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1.5 pb-1.5">
        {items.length === 0 ? (
          <p className="grid h-16 place-items-center rounded-xl border border-dashed text-xs text-muted-foreground">No cards</p>
        ) : (
          items.map((item) => (
            <GithubCard
              key={item.id}
              item={item}
              selected={selected.has(item.id)}
              selecting={selected.size > 0}
              open={openId === item.id}
              goal={goalFor(item.id)}
              onToggle={onToggle}
              onOpen={onOpen}
            />
          ))
        )}
      </div>
    </section>
  )
}
