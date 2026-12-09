"use client"

import { Skeleton } from "@/components/ui/skeleton"

/** Loading outlines shaped like the real BA pages, so the layout doesn't jump when data arrives. */

/** Team: filter pills, then person rows (avatar, name, five number columns, load badge) beside the Unassigned card. */
export function TeamSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the team">
      <div className="mt-4 flex gap-2">
        {[44, 56, 56, 56, 88].map((w, i) => (
          <Skeleton key={i} className="h-7 rounded-full" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-3 py-2.5">
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-36 rounded-md" />
                <Skeleton className="h-3 w-24 rounded-md" />
              </div>
              <div className="hidden items-center gap-1 md:flex">
                {Array.from({ length: 5 }, (_, k) => (
                  <div key={k} className="flex w-16 flex-col items-end gap-1">
                    <Skeleton className="h-3.5 w-5 rounded-md" />
                    <Skeleton className="h-2.5 w-12 rounded-md" />
                  </div>
                ))}
              </div>
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
          ))}
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <Skeleton className="h-4 w-28 rounded-md" />
          <Skeleton className="h-3 w-48 rounded-md" />
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  )
}

/** Wiki: the page tree on the left, a page on the right. */
export function WikiSkeleton() {
  return (
    <div className="absolute inset-0 flex" aria-busy="true" aria-label="Loading the wiki">
      <div className="w-[260px] shrink-0 space-y-2 border-r p-3">
        <Skeleton className="h-8 w-full rounded-full" />
        <Skeleton className="h-8 w-full rounded-full" />
        <Skeleton className="h-8 w-full rounded-full" />
        <div className="space-y-2 pt-3">
          {[70, 55, 80, 45, 65, 50].map((w, i) => (
            <Skeleton key={i} className="h-4 rounded-md" style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1 p-8">
        <div className="mx-auto max-w-3xl space-y-3">
          <Skeleton className="h-7 w-1/3 rounded-md" />
          <Skeleton className="h-3 w-24 rounded-md" />
          <div className="space-y-2 pt-4">
            {[100, 95, 88, 100, 72, 0, 100, 90, 60].map((w, i) => (w ? <Skeleton key={i} className="h-3.5 rounded-md" style={{ width: `${w}%` }} /> : <div key={i} className="h-3" />))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** A kanban: column headers and a few cards each (Asana, the GitHub board). */
export function BoardSkeleton({ columns = 4 }: { columns?: number }) {
  return (
    <div className="flex min-h-0 flex-1 gap-3 overflow-hidden p-4" aria-busy="true" aria-label="Loading the board">
      {Array.from({ length: columns }, (_, c) => (
        <div key={c} className="flex w-72 shrink-0 flex-col gap-2 rounded-xl border bg-card/50 p-2.5">
          <div className="flex items-center gap-2 px-1 py-1">
            <Skeleton className="h-3.5 w-24 rounded-md" />
            <Skeleton className="h-3.5 w-5 rounded-md" />
          </div>
          {Array.from({ length: 4 - (c % 3) }, (_, i) => (
            <div key={i} className="space-y-2 rounded-lg border bg-card p-3">
              <Skeleton className="h-3.5 w-11/12 rounded-md" />
              <Skeleton className="h-3.5 w-2/3 rounded-md" />
              <div className="flex items-center gap-2 pt-1">
                <Skeleton className="h-4 w-14 rounded-full" />
                <Skeleton className="ml-auto size-5 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
