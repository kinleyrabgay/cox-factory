"use client"

import { useMemo } from "react"
import { useAppStore } from "@/lib/store/app-store"
import { botEvents } from "@/lib/store/selectors"
import { AgentEventType } from "@shared"

export function useBotEvents(botId: string) {
  const events = useAppStore((s) => s.events)
  const ba = useAppStore((s) => s.info?.config.mode === "ba")
  return useMemo(() => {
    const mine = botEvents(events, botId)
    // BA: "New session" starts a clean chat (earlier conversations live in the History list).
    if (!ba) return mine
    const at = mine.findLastIndex((e) => e.type === AgentEventType.SessionReset)
    return at < 0 ? mine : mine.slice(at + 1)
  }, [events, botId, ba])
}
