"use client"

import { create } from "zustand"
import type { ChatConversation } from "@shared"
import { chatHistoryApi } from "@/lib/api/endpoints"
import { readCache, writeCache } from "@/lib/swr-cache"

const key = (botId: string) => `ba-chats.${botId}`

interface ChatHistoryState {
  botId: string | null
  chats: ChatConversation[]
  loaded: boolean
  error: string | null
  /** Show the cached list at once, then revalidate. */
  load(botId: string): Promise<void>
  remove(ids: string[]): Promise<void>
  clear(): Promise<void>
}

export const useChatHistory = create<ChatHistoryState>((set, get) => ({
  botId: null,
  chats: [],
  loaded: false,
  error: null,
  async load(botId) {
    if (get().botId !== botId) {
      const cached = readCache<ChatConversation[]>(key(botId))
      set({ botId, chats: cached ?? [], loaded: !!cached, error: null })
    }
    try {
      const { chats } = await chatHistoryApi.list(botId)
      if (get().botId !== botId) return
      set({ chats, loaded: true, error: null })
      writeCache(key(botId), chats)
    } catch (e) {
      set({ error: (e as Error).message, loaded: true })
    }
  },
  async remove(ids) {
    await chatHistoryApi.remove(ids)
    const gone = new Set(ids)
    const chats = get().chats.filter((c) => !gone.has(c.id))
    set({ chats })
    const botId = get().botId
    if (botId) writeCache(key(botId), chats)
  },
  async clear() {
    const botId = get().botId
    if (!botId) return
    await chatHistoryApi.clear(botId)
    set({ chats: [] })
    writeCache(key(botId), [])
  },
}))
