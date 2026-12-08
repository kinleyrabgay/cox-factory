"use client"

import { useState } from "react"
import { ChevronsUpDownIcon, ListTodoIcon, PlusIcon } from "lucide-react"
import type { Goal, Task } from "@shared"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ToneBadge } from "@/components/kit/badge"
import { GOAL_STATUS_META } from "../constants"
import { GoalList } from "./goal-list"

/**
 * Which goal the board shows, as a compact menu in the header instead of a column, so the page keeps
 * its width for the board and the docked bot panel. Opens the same list: search, every goal with its
 * status and progress, and "Tasks without a goal".
 */
export function GoalSwitcher({
  goals,
  tasks,
  current,
  selected,
  looseCount,
  allKey,
  onSelect,
  onNew,
}: {
  goals: Goal[]
  tasks: Task[]
  current: Goal | undefined
  selected: string
  looseCount: number
  allKey: string
  onSelect: (id: string) => void
  /** Missing for viewers who can't start goals. */
  onNew?: () => void
}) {
  const [open, setOpen] = useState(false)
  const meta = current ? GOAL_STATUS_META[current.status] : null

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Switch goal"
          className="flex h-8 max-w-full min-w-0 items-center gap-2 rounded-full border bg-surface px-3 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 data-[state=open]:bg-accent"
        >
          {current ? (
            <>
              <span className="font-mono text-xs text-muted-foreground">{current.id}</span>
              {meta && <ToneBadge tone={meta.tone} dot pulse={meta.live} size="sm">{meta.label}</ToneBadge>}
            </>
          ) : (
            <>
              <ListTodoIcon className="size-4 text-muted-foreground" />
              <span>Tasks without a goal</span>
            </>
          )}
          <span className="text-xs text-muted-foreground tabular-nums">{goals.length} {goals.length === 1 ? "goal" : "goals"}</span>
          <ChevronsUpDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex h-[min(70vh,34rem)] w-80 flex-col overflow-hidden p-0">
        <div className="min-h-0 flex-1">
          <GoalList
            goals={goals}
            tasks={tasks}
            selected={selected}
            looseCount={looseCount}
            allKey={allKey}
            onSelect={(id) => {
              onSelect(id)
              setOpen(false)
            }}
          />
        </div>
        {onNew && (
          <div className="border-t p-2">
            <Button
              size="sm"
              variant="ghost"
              className="w-full justify-start"
              onClick={() => {
                setOpen(false)
                onNew()
              }}
            >
              <PlusIcon data-icon="inline-start" /> New goal
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
