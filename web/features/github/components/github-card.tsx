"use client"

import { memo } from "react"
import { CalendarIcon, GitPullRequestIcon } from "lucide-react"
import type { Goal, GithubField, GithubItem } from "@shared"
import { cn } from "@/lib/utils"
import { Checkbox } from "@/components/ui/checkbox"
import { itemRef } from "../lib/board-view"
import { CARD_MIME, endDrag, startDrag } from "../lib/dnd"
import { dueDate, overdue, priorityDot, shortDate, shortRepo } from "../lib/card-view"
import { Avatars } from "./avatars"
import { GoalBadge } from "./goal-badge"
import { ItemTypeIcon } from "./item-type-icon"

const MAX_LABELS = 3

/** Linked PR chip tone by state: open is live work, merged is done, closed is quiet. */
const PR_TONE: Record<string, string> = { OPEN: "tone-success", MERGED: "tone-info", CLOSED: "tone-neutral" }

interface Props {
  item: GithubItem
  selected: boolean
  /** Anything is selected: checkboxes stay visible. */
  selecting: boolean
  open: boolean
  goal?: Goal
  /** Cards come from more than one repo: name the repo on each. */
  showRepo: boolean
  /** The board's due-date field, if it has one. */
  dueField?: GithubField
  onToggle: (id: string, range: boolean) => void
  onOpen: (id: string) => void
}

/**
 * A GitHub card: the title first, then a quiet meta line (type, repo, number, priority, labels), then
 * linked PR / due date / assignees. Enter opens it, Space selects it; the checkbox shows on hover/focus
 * and stays while anything is selected.
 */
export const GithubCard = memo(function GithubCard({ item, selected, selecting, open, goal, showRepo, dueField, onToggle, onOpen }: Props) {
  const showCheck = selected || selecting
  const pr = item.linkedPrs[0]
  const repo = showRepo ? shortRepo(item.repo) : undefined
  const due = dueDate(item, dueField)
  const extraLabels = item.labels.length - MAX_LABELS
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      data-card-id={item.id}
      onDragStart={(e) => {
        e.dataTransfer.setData(CARD_MIME, item.id)
        e.dataTransfer.effectAllowed = "move"
        startDrag(item.id)
      }}
      onDragEnd={endDrag}
      aria-pressed={selected}
      aria-label={`${itemRef(item)} ${item.title}`}
      onClick={(e) => (e.shiftKey || e.metaKey || e.ctrlKey ? onToggle(item.id, e.shiftKey) : onOpen(item.id))}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen(item.id)
        if (e.key === " ") {
          e.preventDefault()
          onToggle(item.id, e.shiftKey)
        }
      }}
      className={cn(
        "group relative flex cursor-pointer flex-col gap-2 rounded-lg border bg-card p-3 text-[13px] shadow-xs transition-[border-color,box-shadow,background-color] outline-none hover:border-foreground/25 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring/60",
        open && !selected && "border-foreground/30 bg-accent/30",
        selected && "border-brand/60 bg-brand/5 ring-2 ring-brand/15"
      )}
    >
      <div className="flex items-start gap-2">
        <span
          className={cn(
            "mt-0.5 shrink-0 transition-[opacity,width] duration-150",
            showCheck ? "w-4 opacity-100" : "w-0 opacity-0 group-hover:w-4 group-hover:opacity-100 group-focus-within:w-4 group-focus-within:opacity-100"
          )}
          onClick={(e) => {
            e.stopPropagation()
            onToggle(item.id, e.shiftKey)
          }}
        >
          <Checkbox checked={selected} tabIndex={-1} aria-label={`Select ${itemRef(item)}`} />
        </span>
        <p className="line-clamp-2 min-w-0 flex-1 leading-snug font-medium break-words text-foreground">{item.title}</p>
        {goal && <GoalBadge goal={goal} className="shrink-0" />}
      </div>

      <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <ItemTypeIcon item={item} />
        {repo && (
          <span className="min-w-0 truncate" title={item.repo}>
            {repo}
          </span>
        )}
        {item.number !== undefined && <span className="shrink-0 font-mono tabular-nums">#{item.number}</span>}
        {item.priority && (
          <span className="flex min-w-0 items-center gap-1" title={`Priority: ${item.priority}`}>
            <span className={cn("size-2 shrink-0 rounded-full", priorityDot(item.priority))} aria-hidden />
            <span className="sr-only">Priority {item.priority}</span>
          </span>
        )}
        {item.labels.length > 0 && (
          <span className="ml-auto flex shrink-0 items-center gap-1" title={item.labels.map((l) => l.name).join(", ")}>
            {item.labels.slice(0, MAX_LABELS).map((l) => (
              <span
                key={l.name}
                className="size-2 rounded-full bg-muted-foreground/50"
                style={l.color ? { background: `#${l.color.replace("#", "")}` } : undefined}
                aria-hidden
              />
            ))}
            {extraLabels > 0 && <span className="tabular-nums">+{extraLabels}</span>}
          </span>
        )}
      </div>

      {(pr || due || item.assignees.length > 0) && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {pr && (
            // The first linked PR and its state; the count when there are more.
            <span
              className={cn("flex items-center gap-1 rounded-full border px-1.5 tabular-nums", PR_TONE[pr.state] ?? "tone-neutral", "tone-soft")}
              title={`${item.linkedPrs.length} linked pull request(s): #${pr.number} ${pr.state.toLowerCase()}`}
            >
              <GitPullRequestIcon className="size-3" /> #{pr.number}
              {item.linkedPrs.length > 1 && <span>+{item.linkedPrs.length - 1}</span>}
            </span>
          )}
          <span className="ml-auto flex items-center gap-2">
            {due && (
              <span className={cn("flex items-center gap-1 tabular-nums", overdue(due, item) && "text-danger-ink")} title={`${dueField?.name}: ${due}`}>
                <CalendarIcon className="size-3" /> {shortDate(due)}
              </span>
            )}
            <Avatars users={item.assignees} />
          </span>
        </div>
      )}
    </div>
  )
})
