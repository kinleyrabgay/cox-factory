"use client"

import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  AlertCircleIcon,
  Loader2Icon,
  RefreshCwIcon,
  UsersIcon,
} from "lucide-react"
import type { CapacityLoad, PersonCapacity } from "@shared"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { cn } from "@/lib/utils"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"
import {
  loadCapacity,
  setCapacityFilter,
  useCapacityStore,
  type LoadFilter,
} from "@/features/ba/lib/capacity-store"
import { useGithubBoard } from "@/features/github/hooks/use-github-board"
import { editItem } from "@/features/github/lib/edit-actions"
import { useGithubStore } from "@/features/github/lib/github-store"
import { LOAD_LABEL, PersonCard } from "./person-card"
import { TeamSkeleton } from "./ba-skeletons"
import { UnassignedList } from "./unassigned-list"

const FILTERS: LoadFilter[] = ["all", "free", "light", "busy", "overloaded"]
const NO_PEOPLE: PersonCapacity[] = []

interface Pending {
  person: PersonCapacity
  itemId: string
}

export function TeamPage() {
  const data = useCapacityStore((s) => s.data)
  const loading = useCapacityStore((s) => s.loading)
  const error = useCapacityStore((s) => s.error)
  const filter = useCapacityStore((s) => s.filter)
  const board = useGithubStore((s) => s.board)
  const go = useBaStore((s) => s.go)
  const [pending, setPending] = useState<Pending | null>(null)
  useGithubBoard()
  useEffect(() => {
    void loadCapacity(false)
  }, [])

  const people = data?.people ?? NO_PEOPLE
  const counts = useMemo(() => {
    const c: Record<LoadFilter, number> = {
      all: people.length,
      free: 0,
      light: 0,
      busy: 0,
      overloaded: 0,
    }
    for (const p of people) c[p.load as CapacityLoad]++
    return c
  }, [people])
  const shown =
    filter === "all" ? people : people.filter((p) => p.load === filter)
  const unassigned = useMemo(
    () =>
      (board?.items ?? []).filter(
        (i) =>
          !i.archived &&
          i.state !== "CLOSED" &&
          i.state !== "MERGED" &&
          i.assignees.length === 0
      ),
    [board]
  )

  const assign = async (person: PersonCapacity, itemId: string) => {
    const title = board?.items.find((i) => i.id === itemId)?.title ?? "card"
    if (await editItem(itemId, { addAssignees: [person.login] })) {
      toast.success(`Assigned @${person.login}`, { description: title })
      void loadCapacity(true)
    }
  }
  const request = (person: PersonCapacity, itemId: string) => {
    if (person.load === "busy" || person.load === "overloaded")
      setPending({ person, itemId })
    else void assign(person, itemId)
  }

  return (
    <ErrorBoundary label="team">
      <div className="absolute inset-0 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-6 py-8 pb-24">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-semibold">Team</h1>
              <p className="text-[13px] text-muted-foreground">
                {data
                  ? `From GitHub: open work across ${data.scope}, the last ${data.windowDays} days`
                  : "From GitHub: open work across your team"}
                {data &&
                  !data.partial &&
                  ` · as of ${new Date(data.fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
              </p>
              {data?.partial && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-ink">
                  <Loader2Icon className="size-3 animate-spin" /> Showing the board now; open issues, PRs and reviews across the org are on the way…
                </p>
              )}
              {data?.refreshing && !data.partial && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2Icon className="size-3 animate-spin" /> Updating…
                </p>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void loadCapacity(true)}
            >
              {loading ? (
                <Loader2Icon className="animate-spin" />
              ) : (
                <RefreshCwIcon />
              )}{" "}
              Refresh
            </Button>
          </div>

          {error && !data ? (
            <Empty className="mt-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <AlertCircleIcon />
                </EmptyMedia>
                <EmptyTitle>Can&apos;t show the team yet</EmptyTitle>
                <EmptyDescription>{error}</EmptyDescription>
              </EmptyHeader>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => go(BaView.Settings)}>
                  Open Settings → Links
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void loadCapacity(true)}
                >
                  Try again
                </Button>
              </div>
            </Empty>
          ) : !data ? (
            <TeamSkeleton />
          ) : (
            <>
              {error && (
                <p className="mt-3 text-xs text-danger-ink">
                  Refresh failed: {error}
                </p>
              )}
              <div
                className="mt-4 flex flex-wrap gap-1.5"
                role="group"
                aria-label="Filter by load"
              >
                {FILTERS.map((f) => (
                  <Button
                    key={f}
                    size="xs"
                    variant={filter === f ? "secondary" : "outline"}
                    aria-pressed={filter === f}
                    onClick={() => setCapacityFilter(f)}
                  >
                    {f === "all" ? "All" : LOAD_LABEL[f]}{" "}
                    <span className="text-muted-foreground">{counts[f]}</span>
                  </Button>
                ))}
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                <ul
                  className={cn(
                    "divide-y overflow-hidden rounded-xl border bg-card lg:order-1",
                    shown.length === 0 && "border-0 bg-transparent"
                  )}
                >
                  {shown.length === 0 && (
                    <li>
                      <Empty>
                        <EmptyHeader>
                          <EmptyMedia variant="icon">
                            <UsersIcon />
                          </EmptyMedia>
                          <EmptyTitle>
                            {people.length === 0
                              ? "No people found"
                              : "Nobody matches"}
                          </EmptyTitle>
                          <EmptyDescription>
                            {people.length === 0
                              ? "GitHub shows no active people for this scope."
                              : "Try another filter."}
                          </EmptyDescription>
                        </EmptyHeader>
                      </Empty>
                    </li>
                  )}
                  {shown.map((p) => (
                    <PersonCard key={p.login} person={p} onDropCard={request} partial={!!data?.partial} />
                  ))}
                </ul>
                <div className="lg:order-2">
                  <UnassignedList
                    items={unassigned}
                    people={people}
                    onAssign={request}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      <AlertDialog
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Assign to @{pending?.person.login}? They are{" "}
              {pending ? LOAD_LABEL[pending.person.load].toLowerCase() : ""}.
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.person.reasons.join(" · ") ||
                "They already have a full plate."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pending) void assign(pending.person, pending.itemId)
                setPending(null)
              }}
            >
              Assign anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ErrorBoundary>
  )
}
