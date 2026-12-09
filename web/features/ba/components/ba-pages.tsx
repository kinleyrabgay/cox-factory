"use client"

import { BookOpenIcon, FolderKanbanIcon, MessageSquareIcon } from "lucide-react"
import { useAppStore } from "@/lib/store/app-store"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { BotPanel } from "@/features/bot-panel/components/bot-panel"
import { GithubBoard } from "@/features/github/components/github-board"
import { RequirementsPanel } from "@/features/requirements/components/requirements-panel"
import { SettingsPage } from "@/features/settings/components/settings-page"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"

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

function ProjectsPage() {
  const info = useAppStore((s) => s.info)
  return (
    <Placeholder icon={FolderKanbanIcon} title={info?.name ?? "Projects"}>
      This project is set up for business analysis. Adding projects by URL and switching between them is next; for now
      link repos, boards and wikis in <code className="font-mono">.cox/blueprint/blueprint.yaml</code>.
    </Placeholder>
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
  const ba = bots.find((b) => b.role.toLowerCase() === "analyst") ?? bots[0]
  if (!ba)
    return (
      <Placeholder icon={MessageSquareIcon} title="No Business Analyst">
        This project has no analyst bot. Add one with <code className="font-mono">cox mode ba</code>.
      </Placeholder>
    )
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BotPanel botId={ba.id} />
    </div>
  )
}

function StoriesPage() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <RequirementsPanel />
    </div>
  )
}

const PAGES: Record<BaView, React.ComponentType> = {
  [BaView.Projects]: ProjectsPage,
  [BaView.Stories]: StoriesPage,
  [BaView.Board]: GithubBoard,
  [BaView.Wiki]: WikiPage,
  [BaView.Chat]: ChatPage,
  [BaView.Settings]: SettingsPage,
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
