"use client"

import { useEffect } from "react"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { GithubBoard } from "@/features/github/components/github-board"
import { GithubItemInspector } from "@/features/github/components/item-inspector"
import { setGithub, useGithubStore } from "@/features/github/lib/github-store"

/**
 * The GitHub board at full width, with the open card's details floating over its right side
 * (the board never reflows when a card opens). Esc closes it, unless focus is in a field or a
 * popover inside the panel.
 */
export function BaBoardPage() {
  const openId = useGithubStore((s) => s.openItemId)
  useEffect(() => {
    if (!openId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t?.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=listbox], [role=menu]")) return
      setGithub({ openItemId: null })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [openId])
  return (
    <div className="absolute inset-0 min-h-0">
      <GithubBoard />
      {openId && (
        <aside
          aria-label="Card details"
          className="absolute inset-y-2 right-2 z-30 flex w-[min(480px,calc(100%-1rem))] flex-col overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-2xl backdrop-blur-xl ring-1 ring-black/5 animate-in fade-in-0 slide-in-from-right-4 duration-200 dark:ring-white/5"
        >
          <ErrorBoundary label="Card">
            <GithubItemInspector id={openId} />
          </ErrorBoundary>
        </aside>
      )}
    </div>
  )
}
