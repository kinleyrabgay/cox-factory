/* eslint-disable @next/next/no-img-element -- avatars are remote GitHub images */
"use client"

import { UserPlusIcon } from "lucide-react"
import type { GithubItem, PersonCapacity } from "@shared"
import { ToneBadge } from "@/components/kit/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { CARD_MIME, endDrag, startDrag } from "@/features/github/lib/dnd"
import { LOAD_LABEL, LOAD_TONE } from "./person-card"

/** Open board cards nobody is assigned to. Drag one onto a person, or use Assign…. */
export function UnassignedList({ items, people, onAssign }: { items: GithubItem[]; people: PersonCapacity[]; onAssign: (person: PersonCapacity, itemId: string) => void }) {
  return (
    <Card className="min-h-0 gap-0 py-0 lg:max-h-full">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          Unassigned <span className="text-xs font-normal text-muted-foreground">{items.length}</span>
        </CardTitle>
        <p className="text-xs text-muted-foreground">Drag a card onto a person, or use Assign…</p>
      </CardHeader>
      <CardContent className="max-h-[70vh] min-h-0 space-y-1.5 overflow-y-auto p-2 lg:max-h-none lg:flex-1">
        {items.length === 0 && <p className="px-2 py-4 text-center text-[13px] text-muted-foreground">Every open card has an owner.</p>}
        {items.map((it) => (
          <div
            key={it.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(CARD_MIME, it.id)
              e.dataTransfer.effectAllowed = "move"
              startDrag(it.id)
            }}
            onDragEnd={endDrag}
            className="flex cursor-grab items-start gap-2 rounded-md border bg-card p-2 active:cursor-grabbing"
          >
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 text-[13px]">{it.title}</div>
              {it.repo && it.number && (
                <div className="font-mono text-xs text-muted-foreground">
                  {it.repo}#{it.number}
                </div>
              )}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="xs" disabled={people.length === 0}>
                  <UserPlusIcon /> Assign…
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto">
                <DropdownMenuLabel>Least loaded first</DropdownMenuLabel>
                {people.map((p) => (
                  <DropdownMenuItem key={p.login} onSelect={() => onAssign(p, it.id)}>
                    <img src={p.avatarUrl} alt="" className="size-4 rounded-full" />
                    <span className="min-w-0 flex-1 truncate">{p.name ?? p.login}</span>
                    <ToneBadge tone={LOAD_TONE[p.load]} size="sm">
                      {LOAD_LABEL[p.load]}
                    </ToneBadge>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
