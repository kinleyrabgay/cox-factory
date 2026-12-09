"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowLeftIcon, LockIcon } from "lucide-react"
import type { Bot, ChatConversation, StampedEvent } from "@shared"
import { chatHistoryApi } from "@/lib/api/endpoints"
import { useAppStore } from "@/lib/store/app-store"
import { timeAgo } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Callout } from "@/components/kit/callout"
import { buildTranscript, startsAssistantBlock } from "@/features/chat/lib/transcript"
import { ChatRow } from "@/features/chat/components/chat-row"

/** A past conversation as a read-only transcript, with a way back to the current chat. Mount with `key={chat.id}`. */
export function PastChat({ bot, chat, onBack, actions }: { bot: Bot; chat: ChatConversation; onBack: () => void; actions?: React.ReactNode }) {
  const bots = useAppStore((s) => s.bots)
  const [events, setEvents] = useState<StampedEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    chatHistoryApi
      .get(chat.id)
      .then((t) => live && setEvents(t.events))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [chat.id])

  const items = useMemo(() => (events ? buildTranscript(events, undefined, false) : []), [events])
  const nameOf = (id: string) => (id === "human" ? "You" : (bots.find((b) => b.id === id)?.name ?? id))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b bg-muted/40 px-3">
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeftIcon data-icon="inline-start" /> Back to current chat
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{chat.title}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <LockIcon className="size-3" /> Read-only · {timeAgo(chat.startedAt)}. {bot.name} continues only the current chat.
          </p>
        </div>
        {actions}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {error ? (
          <Callout tone="danger">{error}</Callout>
        ) : !events ? (
          <div className="space-y-4" aria-busy="true" aria-label="Loading conversation">
            <Skeleton className="ml-auto h-9 w-2/5 rounded-2xl" />
            <Skeleton className="h-16 w-4/5 rounded-xl" />
            <Skeleton className="ml-auto h-9 w-1/3 rounded-2xl" />
            <Skeleton className="h-24 w-4/5 rounded-xl" />
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((it, i) => (
              <ChatRow key={it.key} item={it} bot={bot} nameOf={nameOf} showAvatar={startsAssistantBlock(items, i)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
