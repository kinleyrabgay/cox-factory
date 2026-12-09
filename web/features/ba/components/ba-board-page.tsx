"use client"

import { XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { GithubBoard } from "@/features/github/components/github-board"
import { githubItemLabel, GithubItemInspector } from "@/features/github/components/item-inspector"
import { setGithub, useGithubStore } from "@/features/github/lib/github-store"

/** The GitHub board, with the open card's details docked on the right (the dev UI's Inspector). */
export function BaBoardPage() {
  const openId = useGithubStore((s) => s.openItemId)
  return (
    <div className="absolute inset-0 flex min-h-0">
      <div className="relative min-w-0 flex-1">
        <GithubBoard />
      </div>
      {openId && (
        <aside className="flex w-[min(520px,45%)] shrink-0 flex-col border-l bg-background">
          <div className="flex h-11 shrink-0 items-center gap-2 border-b px-3">
            <span className="truncate text-sm font-medium">{githubItemLabel(openId)}</span>
            <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close" onClick={() => setGithub({ openItemId: null })}>
              <XIcon />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ErrorBoundary label="Card">
              <GithubItemInspector id={openId} />
            </ErrorBoundary>
          </div>
        </aside>
      )}
    </div>
  )
}
