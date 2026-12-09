"use client"

import { useEffect, useState } from "react"
import { BA_SECTION_GROUPS, SettingsSection } from "@/features/settings/lib/constants"
import { useSettingsNav } from "@/features/settings/lib/settings-nav"
import { HistoryIcon, MessageSquareIcon, SquarePenIcon } from "lucide-react"
import { BotStatus } from "@shared"
import { botApi } from "@/lib/api/endpoints"
import { isBusy } from "@/lib/constants"
import type { Bot, ChatConversation } from "@shared"
import { Button } from "@/components/ui/button"
import { ChatHistorySheet } from "./chat-history/chat-history-sheet"
import { PastChat } from "./chat-history/past-chat"
import { useAppStore } from "@/lib/store/app-store"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { BotPanel } from "@/features/bot-panel/components/bot-panel"
import { BaBoardPage } from "./ba-board-page"
import { RequirementsPanel } from "@/features/requirements/components/requirements-panel"
import { SettingsPage } from "@/features/settings/components/settings-page"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"
import { TeamPage } from "./team-page"
import { BaProjectsPage } from "./ba-projects-page"
import { WikiPage } from "./wiki/wiki-page"
import { AsanaPage } from "./asana/asana-page"
import { ChatQuickActions } from "./chat-quick-actions"

function Placeholder({ icon: Icon, title, children }: { icon: React.ComponentType; title: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-0 flex-1 place-items-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription>{children}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  )
}

function ChatPage() {
  const bots = useAppStore((s) => s.bots)
  const wanted = useBaStore((s) => s.parts[0])
  const ba = bots.find((b) => b.id === wanted) ?? bots.find((b) => b.role.toLowerCase() === "analyst") ?? bots[0]
  if (!ba)
    return (
      <Placeholder icon={MessageSquareIcon} title="No Business Analyst">
        This project has no analyst bot. Add one with <code className="font-mono">cox mode ba</code>.
      </Placeholder>
    )
  return <ChatWithHistory bot={ba} />
}

/** The analyst chat with a History button: earlier conversations open read-only; the live chat stays one click away. */
function ChatWithHistory({ bot }: { bot: Bot }) {
  const [open, setOpen] = useState(false)
  const [past, setPast] = useState<ChatConversation | null>(null)
  const busy = useAppStore((s) => isBusy(s.statuses[bot.id]?.status ?? BotStatus.Idle))
  const actions = (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="text-muted-foreground"
        disabled={busy && !past}
        title={busy && !past ? `Wait for ${bot.name} to finish, or stop it` : "Start a new conversation (the current one stays in History)"}
        onClick={() => {
          setPast(null)
          void botApi.resetSession(bot.id)
        }}
      >
        <SquarePenIcon data-icon="inline-start" /> New chat
      </Button>
      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setOpen(true)}>
        <HistoryIcon data-icon="inline-start" /> History
      </Button>
    </>
  )
  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col">
        {past ? (
          <PastChat key={past.id} bot={bot} chat={past} onBack={() => setPast(null)} actions={actions} />
        ) : (
          <div className="min-h-0 flex-1">
            <BotPanel botId={bot.id} aboveComposer={<ChatQuickActions botId={bot.id} />} headerActions={actions} closable={false} />
          </div>
        )}
      </div>
      <ChatHistorySheet
        botId={bot.id}
        open={open}
        onOpenChange={setOpen}
        onOpenChat={(c) => {
          // The live conversation is the chat itself.
          setPast(c.current ? null : c)
          setOpen(false)
        }}
      />
    </div>
  )
}

function StoriesPage() {
  return (
    <div className="absolute inset-0 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6 py-8 pb-24">
        <RequirementsPanel title="New story" subtitle="Paste a note, a client email or a call transcript; the Business Analyst writes the stories, acceptance criteria and open questions." />
      </div>
    </div>
  )
}

const PAGES: Record<BaView, React.ComponentType> = {
  [BaView.Projects]: BaProjectsPage,
  [BaView.Stories]: StoriesPage,
  [BaView.Board]: BaBoardPage,
  [BaView.Asana]: AsanaPage,
  [BaView.Team]: TeamPage,
  [BaView.Wiki]: WikiPage,
  [BaView.Chat]: ChatPage,
  [BaView.Settings]: BaSettingsPage,
}

/** BA settings open on Links, and never on a section BA doesn't show. */
function BaSettingsPage() {
  useEffect(() => {
    const ids = BA_SECTION_GROUPS.flatMap((g) => g.ids)
    const { active, setActive } = useSettingsNav.getState()
    if (!ids.includes(active) || active === SettingsSection.General) setActive(SettingsSection.Links)
  }, [])
  return <SettingsPage />
}

export function BaPage() {
  const view = useBaStore((s) => s.view)
  const Page = PAGES[view]
  return (
    <ErrorBoundary label={view}>
      <Page />
    </ErrorBoundary>
  )
}
