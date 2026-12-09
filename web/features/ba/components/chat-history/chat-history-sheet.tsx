"use client"

import { useEffect, useMemo, useState } from "react"
import { HistoryIcon, SearchIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import type { ChatConversation } from "@shared"
import { timeAgo } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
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
import { ToneBadge } from "@/components/kit/badge"
import { Callout } from "@/components/kit/callout"
import { useChatHistory } from "@/features/ba/lib/chat-history"

type Confirm = { kind: "one"; chat: ChatConversation } | { kind: "selected" } | { kind: "all" } | null

function ListSkeleton() {
  return (
    <div className="space-y-1 p-2" aria-busy="true" aria-label="Loading history">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg px-2 py-2.5">
          <Skeleton className="size-4 rounded-sm" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-3/4 rounded-md" />
            <Skeleton className="h-3 w-1/3 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** The past conversations with one bot: search, open (read-only), delete one, several or all. */
export function ChatHistorySheet({ botId, open, onOpenChange, onOpenChat }: {
  botId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenChat: (chat: ChatConversation) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        {/* Mounted only while open: the list refreshes each time and selection starts empty. */}
        <HistoryBody botId={botId} onOpenChat={onOpenChat} />
      </SheetContent>
    </Sheet>
  )
}

function HistoryBody({ botId, onOpenChat }: { botId: string; onOpenChat: (chat: ChatConversation) => void }) {
  const { chats, loaded, error, load, remove, clear } = useChatHistory()
  const [query, setQuery] = useState("")
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void load(botId)
  }, [botId, load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? chats.filter((c) => c.title.toLowerCase().includes(q)) : chats
  }, [chats, query])

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (!n.delete(id)) n.add(id)
      return n
    })

  const run = async () => {
    if (!confirm) return
    setBusy(true)
    try {
      if (confirm.kind === "all") await clear()
      else await remove(confirm.kind === "one" ? [confirm.chat.id] : [...picked])
      setPicked(new Set())
      toast.success("Deleted")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const count = confirm?.kind === "selected" ? picked.size : 1

  return (
    <>
        <SheetHeader className="border-b">
          <SheetTitle>Chat history</SheetTitle>
          <SheetDescription>Earlier conversations. Opening one is read-only; the analyst continues only the current chat.</SheetDescription>
        </SheetHeader>

        <div className="flex items-center gap-2 border-b p-2">
          <div className="relative min-w-0 flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search conversations" aria-label="Search conversations" className="h-8 pl-8" />
          </div>
          {picked.size > 0 ? (
            <Button variant="destructive" size="sm" onClick={() => setConfirm({ kind: "selected" })}>
              <Trash2Icon data-icon="inline-start" /> Delete selected ({picked.size})
            </Button>
          ) : (
            <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={!chats.length} onClick={() => setConfirm({ kind: "all" })}>
              Clear all
            </Button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {error && !chats.length ? (
            <div className="p-3">
              <Callout tone="danger">{error}</Callout>
            </div>
          ) : !loaded ? (
            <ListSkeleton />
          ) : !shown.length ? (
            <Empty className="h-full">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HistoryIcon />
                </EmptyMedia>
                <EmptyTitle>{chats.length ? "No match" : "No earlier conversations"}</EmptyTitle>
                <EmptyDescription>{chats.length ? "Try another word." : "Conversations you have with the analyst show up here."}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="space-y-0.5 p-2">
              {shown.map((c) => (
                <li key={c.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/60">
                  <Checkbox checked={picked.has(c.id)} onCheckedChange={() => toggle(c.id)} aria-label={`Select ${c.title}`} />
                  <button type="button" onClick={() => onOpenChat(c)} className="min-w-0 flex-1 rounded-md px-1 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                    <span className="block truncate text-sm font-medium">{c.title}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                      {timeAgo(c.endedAt)} · {c.messages} {c.messages === 1 ? "message" : "messages"}
                      {c.current && <ToneBadge tone="info">Current</ToneBadge>}
                    </span>
                  </button>
                  <Button variant="ghost" size="icon-xs" className="text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100" aria-label={`Delete ${c.title}`} onClick={() => setConfirm({ kind: "one", chat: c })}>
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.kind === "all" ? "Delete all chat history?" : count === 1 ? "Delete this conversation?" : `Delete ${count} conversations?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "all" ? "Every conversation with the analyst is removed from this project's logs." : "The conversation is removed from this project's logs."} This cannot be undone.
              {confirm?.kind === "one" && confirm.chat.current && " It is the current chat: the analyst forgets it and you start a new session."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                void run()
              }}
            >
              {busy ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
