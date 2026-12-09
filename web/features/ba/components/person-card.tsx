/* eslint-disable @next/next/no-img-element -- avatars are remote GitHub images */
"use client"

import { useState } from "react"
import { ChevronDownIcon, ExternalLinkIcon } from "lucide-react"
import type { CapacityItem, CapacityLoad, PersonCapacity } from "@shared"
import { cn } from "@/lib/utils"
import { ToneBadge } from "@/components/kit/badge"
import { Skeleton } from "@/components/ui/skeleton"
import type { Tone } from "@/components/kit/tone"
import { CARD_MIME } from "@/features/github/lib/dnd"

export const LOAD_TONE: Record<CapacityLoad, Tone> = {
  free: "success",
  light: "info",
  busy: "warning",
  overloaded: "danger",
}
export const LOAD_LABEL: Record<CapacityLoad, string> = {
  free: "Free",
  light: "Light",
  busy: "Busy",
  overloaded: "Overloaded",
}

function ItemLink({ item }: { item: CapacityItem }) {
  const text = (
    <>
      <span className="font-mono text-xs text-muted-foreground">
        {item.ref}
      </span>{" "}
      <span>{item.title}</span>
    </>
  )
  return item.url ? (
    <a
      href={item.url}
      target="_blank"
      rel="noreferrer"
      className="flex items-start gap-1 truncate text-[13px] hover:text-brand-ink hover:underline"
    >
      <span className="min-w-0 truncate">{text}</span>
      <ExternalLinkIcon className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
    </a>
  ) : (
    <span className="block truncate text-[13px]">{text}</span>
  )
}

/** One number with its label; muted when zero. */
function Stat({
  value,
  label,
  hint,
  warn,
}: {
  value: number
  label: string
  hint: string
  warn?: boolean
}) {
  return (
    <span
      title={hint}
      className={cn(
        "flex w-16 shrink-0 flex-col items-end leading-tight",
        value === 0 && "opacity-45"
      )}
    >
      <span
        className={cn(
          "text-sm font-medium tabular-nums",
          warn && "tone-text tone-warning"
        )}
      >
        {value}
      </span>
      <span className="text-[11px] text-muted-foreground">{label}</span>
    </span>
  )
}

/** Drop a board card on a person to assign them. */
function useCardDrop(person: PersonCapacity, onDropCard: (person: PersonCapacity, itemId: string) => void) {
  const [over, setOver] = useState(false)
  const props = {
    "data-person": person.login,
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(CARD_MIME)) return
      e.preventDefault()
      setOver(true)
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      setOver(false)
      const id = e.dataTransfer.getData(CARD_MIME)
      if (!id) return
      e.preventDefault()
      onDropCard(person, id)
    },
  }
  return { over, props }
}

function LoadBadge({ person, partial }: { person: PersonCapacity; partial: boolean }) {
  return partial ? (
    <Skeleton className="h-5 w-16 rounded-full" />
  ) : (
    <ToneBadge tone={LOAD_TONE[person.load]} size="sm">
      {LOAD_LABEL[person.load]}
    </ToneBadge>
  )
}

/** A tile line: the title first, then just "#123" (the full ref is in the tooltip). */
function TileItem({ item }: { item: CapacityItem }) {
  const num = /#\d+$/.exec(item.ref)?.[0]
  const body = (
    <>
      <span className="min-w-0 flex-1 truncate">{item.title || item.ref}</span>
      {num && <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{num}</span>}
    </>
  )
  const cls = "flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px]"
  return item.url ? (
    <a href={item.url} target="_blank" rel="noreferrer" title={item.ref} className={cn(cls, "hover:bg-accent/50 hover:text-brand-ink")}>
      {body}
    </a>
  ) : (
    <span title={item.ref} className={cls}>{body}</span>
  )
}

const STATS = (p: PersonCapacity) => [
  { value: p.inProgress.length, label: "in progress", short: "doing", hint: "Cards in an active column on this board" },
  { value: p.openPrs, label: "open PRs", short: "PRs", hint: "Open, non-draft pull requests they authored" },
  { value: p.reviewRequests, label: "reviews", short: "reviews", hint: "Pull requests waiting on their review", warn: p.reviewRequests > 5 },
  { value: p.assignedOpen, label: "issues", short: "issues", hint: "Open issues assigned to them across the org", warn: p.assignedOpen > 15 },
  { value: p.activity14d, label: "active 14d", short: "14d", hint: "Issues and PRs they touched in the last 14 days" },
]

/** One person as a grid tile: who, load, the numbers, and what they are on. Also a drop target. */
export function PersonTile({
  person,
  onDropCard,
  partial = false,
}: {
  person: PersonCapacity
  partial?: boolean
  onDropCard: (person: PersonCapacity, itemId: string) => void
}) {
  const { over, props } = useCardDrop(person, onDropCard)
  const idle = person.activity14d === 0
  const on = [...person.inProgress, ...person.elsewhere]
  return (
    <li
      {...props}
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 transition-colors",
        over && "bg-brand/10 ring-2 ring-brand/40"
      )}
    >
      <div className="flex items-start gap-3">
        <img src={person.avatarUrl} alt="" className="size-10 shrink-0 rounded-full bg-muted" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium" title={person.name ?? person.login}>{person.name ?? person.login}</div>
          <div className="truncate text-xs text-muted-foreground">
            @{person.login}
            {idle && " · quiet 14d"}
          </div>
        </div>
        <LoadBadge person={person} partial={partial} />
      </div>
      <div className="grid grid-cols-5 gap-1 rounded-lg bg-surface/60 px-2 py-2">
        {STATS(person).map((s) => (
          <span key={s.label} title={s.hint} className={cn("flex min-w-0 flex-col items-center leading-tight", s.value === 0 && "opacity-45")}>
            <span className={cn("text-sm font-medium tabular-nums", s.warn && "tone-text tone-warning")}>{s.value}</span>
            <span className="truncate text-[10px] text-muted-foreground">{s.short}</span>
          </span>
        ))}
      </div>
      <div className="-mx-1.5 min-h-0 flex-1">
        {on.length === 0 ? (
          <p className="px-1.5 text-xs text-muted-foreground">{partial ? "Loading their open work…" : "Nothing open right now."}</p>
        ) : (
          <>
            {on.slice(0, 3).map((i) => (
              <TileItem key={i.ref} item={i} />
            ))}
            {on.length > 3 && <p className="px-1.5 text-xs text-muted-foreground">+{on.length - 3} more</p>}
          </>
        )}
      </div>
      {!partial && person.reasons.length > 0 && (
        <p className="line-clamp-2 border-t pt-2 text-[11px] text-muted-foreground">{person.reasons.join(" · ")}</p>
      )}
    </li>
  )
}

/** One person's workload as a compact row. Also a drop target: drop a card on it to assign them. */
export function PersonCard({
  person,
  onDropCard,
  partial = false,
}: {
  person: PersonCapacity
  /** Board-only numbers so far: no load yet, org-wide counts on the way. */
  partial?: boolean
  onDropCard: (person: PersonCapacity, itemId: string) => void
}) {
  const { over, props } = useCardDrop(person, onDropCard)
  const [open, setOpen] = useState(false)
  const details = person.inProgress.length + person.elsewhere.length > 0
  const idle = person.activity14d === 0
  return (
    <li
      {...props}
      className={cn(
        "transition-colors",
        over && "bg-brand/10 ring-2 ring-brand/40 ring-inset"
      )}
    >
      <button
        type="button"
        onClick={() => details && setOpen(!open)}
        aria-expanded={details ? open : undefined}
        className={cn(
          "flex w-full items-center gap-3 px-3 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          details && "hover:bg-accent/40"
        )}
      >
        <img
          src={person.avatarUrl}
          alt=""
          className="size-8 shrink-0 rounded-full bg-muted"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-medium">
              {person.name ?? person.login}
            </span>
            {idle && (
              <span className="shrink-0 rounded-full border px-1.5 text-[10px] text-muted-foreground">
                quiet 14d
              </span>
            )}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            @{person.login}
            {person.inProgress.length > 0 &&
              ` · working on ${person.inProgress[0]!.ref}${person.inProgress.length > 1 ? ` +${person.inProgress.length - 1}` : ""}`}
          </span>
        </span>
        <span className="hidden items-center gap-1 md:flex">
          {STATS(person).map((st) => (
            <Stat key={st.label} {...st} />
          ))}
        </span>
        <span className="flex w-24 shrink-0 justify-end">
          <LoadBadge person={person} partial={partial} />
        </span>
        <ChevronDownIcon
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            !details && "invisible",
            open && "rotate-180"
          )}
          aria-hidden
        />
      </button>
      {open && (
        <div className="space-y-2 border-t bg-surface/50 px-3 py-2.5 pl-14">
          <p className="text-xs text-muted-foreground">
            {person.reasons.join(" · ")}
          </p>
          {person.inProgress.length > 0 && (
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-muted-foreground">
                In progress on this board
              </div>
              {person.inProgress.map((i) => (
                <ItemLink key={i.ref} item={i} />
              ))}
            </div>
          )}
          {person.elsewhere.length > 0 && (
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-muted-foreground">
                Open elsewhere in the org
              </div>
              {person.elsewhere.map((i) => (
                <ItemLink key={i.ref} item={i} />
              ))}
            </div>
          )}
          {person.estimateOnBoard !== undefined && (
            <p className="text-xs text-muted-foreground">
              Estimate on this board: {person.estimateOnBoard}
            </p>
          )}
        </div>
      )}
    </li>
  )
}
