"use client"

import { useEffect } from "react"
import { BA_SECTION_GROUPS, SettingsSection } from "@/features/settings/lib/constants"
import { useSettingsNav } from "@/features/settings/lib/settings-nav"
import { BookOpenIcon, MessageSquareIcon } from "lucide-react"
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

function WikiPage() {
  return (
    <Placeholder icon={BookOpenIcon} title="Wiki">
      Read, search and edit the GitHub wiki of your linked repos here, and let the Business Analyst draft pages from
      stories. Coming in a later step.
    </Placeholder>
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
  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col">
        <BotPanel botId={ba.id} />
      </div>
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
