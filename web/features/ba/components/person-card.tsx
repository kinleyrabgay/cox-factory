/* eslint-disable @next/next/no-img-element -- avatars are remote GitHub images */
"use client"

import { useState } from "react"
import { ChevronDownIcon, ExternalLinkIcon, GitPullRequestIcon, EyeIcon, ActivityIcon } from "lucide-react"
import type { CapacityItem, CapacityLoad, PersonCapacity } from "@shared"
import { cn } from "@/lib/utils"
import { ToneBadge } from "@/components/kit/badge"
import type { Tone } from "@/components/kit/tone"
import { Card } from "@/components/ui/card"
import { CARD_MIME } from "@/features/github/lib/dnd"

export const LOAD_TONE: Record<CapacityLoad, Tone> = { free: "success", light: "info", busy: "warning", overloaded: "danger" }
export const LOAD_LABEL: Record<CapacityLoad, string> = { free: "Free", light: "Light", busy: "Busy", overloaded: "Overloaded" }

function ItemLink({ item }: { item: CapacityItem }) {
  const text = (
    <>
      <span className="font-mono text-xs text-muted-foreground">{item.ref}</span> <span>{item.title}</span>
    </>
  )
  return item.url ? (
    <a href={item.url} target="_blank" rel="noreferrer" className="flex items-start gap-1 truncate text-[13px] hover:text-brand-ink hover:underline">
      <span className="min-w-0 truncate">{text}</span>
      <ExternalLinkIcon className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
    </a>
  ) : (
    <span className="block truncate text-[13px]">{text}</span>
  )
}

/** One person's workload. Also a drop target: drop a card on it to assign them. */
export function PersonCard({ person, onDropCard }: { person: PersonCapacity; onDropCard: (person: PersonCapacity, itemId: string) => void }) {
  const [over, setOver] = useState(false)
  const [more, setMore] = useState(false)
  const accepts = (e: React.DragEvent) => e.dataTransfer.types.includes(CARD_MIME)
  return (
    <Card
      data-person={person.login}
      onDragOver={(e) => {
        if (!accepts(e)) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        const id = e.dataTransfer.getData(CARD_MIME)
        if (!id) return
        e.preventDefault()
        onDropCard(person, id)
      }}
      className={cn("gap-3 p-4 transition-colors", over && "border-brand bg-brand/5 ring-2 ring-brand/40")}
    >
      <div className="flex items-center gap-3">
        <img src={person.avatarUrl} alt="" className="size-9 shrink-0 rounded-full bg-muted" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{person.name ?? person.login}</div>
          <div className="truncate text-xs text-muted-foreground">@{person.login}</div>
        </div>
        <ToneBadge tone={LOAD_TONE[person.load]} dot>
          {LOAD_LABEL[person.load]}
        </ToneBadge>
      </div>
      {person.reasons.length > 0 && (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {person.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <div className="space-y-1">
        <div className="text-xs font-medium text-muted-foreground">In progress</div>
        {person.inProgress.length === 0 ? <p className="text-[13px] text-muted-foreground">Nothing in progress</p> : person.inProgress.map((i) => <ItemLink key={i.ref} item={i} />)}
      </div>
      {person.elsewhere.length > 0 && (
        <div>
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ChevronDownIcon className={cn("size-3.5 transition-transform", !more && "-rotate-90")} />
            {person.elsewhere.length} more elsewhere
          </button>
          {more && (
            <div className="mt-1 space-y-1 pl-4">
              {person.elsewhere.map((i) => (
                <ItemLink key={i.ref} item={i} />
              ))}
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1" title="Open PRs">
          <GitPullRequestIcon className="size-3.5" />
          {person.openPrs} PRs
        </span>
        <span className="flex items-center gap-1" title="Reviews requested">
          <EyeIcon className="size-3.5" />
          {person.reviewRequests} reviews
        </span>
        <span className="flex items-center gap-1" title="Activity in the window">
          <ActivityIcon className="size-3.5" />
          {person.activity14d} activity
        </span>
        {person.estimateOnBoard !== undefined && <span className="ml-auto">Estimate on board: {person.estimateOnBoard}</span>}
      </div>
    </Card>
  )
}
