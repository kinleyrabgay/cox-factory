"use client"

import { useEffect } from "react"
import { useTheme } from "next-themes"
import {
  loadTrackerStatuses,
  useTrackerStore,
} from "@/features/issues/lib/tracker-store"
import {
  loadReviews,
  useReviewStore,
} from "@/features/reviews/lib/review-store"
import { useContextStore } from "@/features/context/lib/context-store"
import { useSentryStore } from "@/features/sentry/lib/sentry-store"
import {
  GlobeIcon,
  LayoutGridIcon,
  MoonIcon,
  SearchIcon,
  SunIcon,
} from "lucide-react"
import { BotStatus, TaskStatus } from "@shared"
import { STATUS_META, View, isBusy } from "@/lib/constants"
import { useAppStore } from "@/lib/store/app-store"
import { VIEW_META } from "@/lib/views"
import { useNeedsYou } from "@/hooks/use-needs-you"
import { ToneDot } from "@/components/kit/badge"
import { TONE_CLASS, type Tone } from "@/components/kit/tone"
import { Kbd } from "@/components/ui/kbd"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { BotAvatar } from "@/components/shared/bot-avatar"
import { CollapsibleSidebarGroup } from "@/components/shared/collapsible-sidebar-group"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { SkillLibrary } from "@/features/skills/components/skill-library"
import { useGithubStore } from "@/features/github/lib/github-store"
import { myOpenCount } from "@/features/github/lib/board-view"
import { useFindingCounts } from "@/features/security/hooks/use-finding-counts"
import { cn } from "@/lib/utils"
import { useIsMember } from "@/features/room/lib/room-store"
import { OWNER_ONLY_VIEWS } from "@/features/room/components/room-presence"
import { RepoSwitcher } from "@/features/workspaces/components/repo-switcher"
import { ProjectSwitcher } from "@/features/workspaces/components/project-switcher"
import { ProjectRail } from "@/features/workspaces/components/project-rail"
import {
  SettingsBackButton,
  SettingsSidebarNav,
} from "@/features/settings/components/settings-sidebar"

export function AppSidebar() {
  // Teammates in the team room: no owner-only pages (sources on the owner's tokens, settings) or skill editing.
  const member = useIsMember()
  const view = useAppStore((s) => s.view)
  const settings =
    !member && (view === View.Settings || view === View.Connections)
  return (
    <Sidebar variant="inset" collapsible="icon" className="p-0 [&>[data-slot=sidebar-inner]]:flex-row">
      <ProjectRail member={member} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-2 pr-1 pl-1.5 group-data-[collapsible=icon]:p-2">
      <SidebarHeader className="gap-1.5 pb-1">
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:flex-none">
            <ProjectSwitcher member={member} />
          </div>
          {/* The rail carries search and Home; these come back when the sidebar collapses to icons. */}
          <div className="hidden group-data-[collapsible=icon]:flex">
            <HeaderActions member={member} />
          </div>
        </div>
        {/* Multi-repo projects: which repo the board and map show (renders nothing on a plain folder). */}
        {!settings && (
          <ErrorBoundary label="Repo" compact fallback={null}>
            <RepoSwitcher className="h-8 w-full max-w-none text-xs group-data-[collapsible=icon]:hidden [&>svg:last-child]:ml-auto" />
          </ErrorBoundary>
        )}
      </SidebarHeader>
      <SidebarContent className="gap-0">
        {settings ? (
          <ErrorBoundary label="Settings navigation" compact>
            <SidebarGroup className="py-1">
              <SettingsBackButton />
            </SidebarGroup>
            <SettingsSidebarNav />
          </ErrorBoundary>
        ) : (
          <>
            <ErrorBoundary label="Navigation" compact>
              <PrimaryNav />
              {!member && <SourcesNav />}
              <OversightNav />
            </ErrorBoundary>
            <BotList />
            {!member && <SkillLibrary />}
          </>
        )}
      </SidebarContent>
      {/* Settings, theme and the live status sit on the rail; collapsed to icons, they come back here. */}
      <SidebarFooter className="hidden group-data-[collapsible=icon]:flex">
        {!member && !settings && <SettingsNav />}
        <FooterStatus />
      </SidebarFooter>
      </div>
      <SidebarRail />
    </Sidebar>
  )
}

/** Search (⌘K) and back to Home, as quiet icons beside the project switcher (Linear's header pattern). */
function HeaderActions({ member }: { member: boolean }) {
  const setPalette = useAppStore((s) => s.setPaletteOpen)
  const setView = useAppStore((s) => s.setView)
  return (
    <div className="flex shrink-0 items-center gap-0.5 group-data-[collapsible=icon]:flex-col">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-foreground"
            onClick={() => setPalette(true)}
            aria-label="Search and commands (⌘K)"
          >
            <SearchIcon />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          Search and commands <Kbd className="ml-1">⌘K</Kbd>
        </TooltipContent>
      </Tooltip>
      {!member && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setView(View.Home)}
              aria-label="All workspaces"
            >
              <LayoutGridIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">All workspaces</TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}

/** Where you spend the day: the team, what needs you, the work. */
function PrimaryNav() {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const needs = useNeedsYou()
  const openTasks = useAppStore(
    (s) => s.tasks.filter((t) => t.status !== TaskStatus.Done).length
  )
  const failedRuns = useAppStore((s) => s.automation?.failedSinceSeen ?? 0)
  const staleCards = useContextStore((s) =>
    s.status?.enabled ? s.status.cards.stale : 0
  )
  const member = useIsMember()
  const all: NavItem[] = [
    {
      view: View.Inbox,
      badge: needs.total,
      tone: "warning",
      badgeLabel: `${needs.total} waiting on you`,
    },
    { view: View.Team, badge: 0 },
    {
      view: View.Work,
      badge: openTasks,
      badgeLabel: `${openTasks} open tasks`,
      alert: needs.plans > 0 && "a plan needs your review",
    },
    {
      view: View.Context,
      badge: 0,
      alert:
        staleCards > 0 &&
        `${staleCards} module ${staleCards === 1 ? "card is" : "cards are"} out of date`,
    },
    {
      view: View.Automation,
      badge: failedRuns,
      tone: "danger",
      badgeLabel: `${failedRuns} automation ${failedRuns === 1 ? "run" : "runs"} failed`,
    },
  ]
  const items = member ? all.filter((i) => !OWNER_ONLY_VIEWS.has(i.view)) : all
  return (
    <SidebarGroup className="py-1">
      <SidebarGroupContent>
        <NavItems items={items} active={view} onSelect={setView} />
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

/** Where work comes from. */
function SourcesNav() {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const openPages = useAppStore((s) => Object.keys(s.previews).length)
  const myCards = useGithubStore((s) =>
    myOpenCount(s.board?.items, s.board?.viewer)
  )
  // New or regressed issues in the list the Sentry page last loaded.
  const freshIssues = useSentryStore(
    (s) =>
      s.issues.filter(
        (i) => i.substatus === "new" || i.substatus === "regressed"
      ).length
  )
  // Linear and Jira appear once connected (or configured for the team); reviews once there is one.
  const linearOn = useTrackerStore((s) => !!s.linear.status?.config)
  const jiraOn = useTrackerStore((s) => !!s.jira.status?.config)
  const draftReviews = useReviewStore(
    (s) => s.reviews.filter((r) => r.state === "ready").length
  )
  useEffect(() => {
    void loadTrackerStatuses()
    void loadReviews()
  }, [])
  const items: NavItem[] = [
    {
      view: View.Github,
      badge: myCards,
      badgeLabel: `${myCards} open cards assigned to you`,
    },
    {
      view: View.Reviews,
      badge: draftReviews,
      tone: "warning",
      badgeLabel: `${draftReviews} review ${draftReviews === 1 ? "draft" : "drafts"} to post`,
    },
    ...(linearOn || view === View.Linear ? [{ view: View.Linear }] : []),
    ...(jiraOn || view === View.Jira ? [{ view: View.Jira }] : []),
    {
      view: View.Sentry,
      badge: freshIssues,
      tone: "danger",
      badgeLabel: `${freshIssues} new or regressed ${freshIssues === 1 ? "issue" : "issues"}`,
    },
    {
      view: View.Browser,
      badge: openPages,
      badgeLabel: `${openPages} open pages`,
    },
  ]
  return (
    <CollapsibleSidebarGroup id="sources" label="Sources">
      <SidebarGroupContent>
        <NavItems items={items} active={view} onSelect={setView} />
      </SidebarGroupContent>
    </CollapsibleSidebarGroup>
  )
}

/** What the bots did. */
function OversightNav() {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const { openCritical, openWarning } = useFindingCounts()
  const items: NavItem[] = [
    {
      view: View.Security,
      badge: openCritical || openWarning,
      tone: openCritical ? "danger" : "warning",
      badgeLabel: openCritical
        ? `${openCritical} open critical`
        : `${openWarning} open warnings`,
    },
    { view: View.Audit },
    { view: View.Insights },
  ]
  return (
    <CollapsibleSidebarGroup id="governance" label="Oversight">
      <SidebarGroupContent>
        <NavItems items={items} active={view} onSelect={setView} />
      </SidebarGroupContent>
    </CollapsibleSidebarGroup>
  )
}

function SettingsNav() {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const { connections } = useNeedsYou()
  const items: NavItem[] = [
    {
      view: View.Settings,
      badge: connections,
      tone: "warning",
      badgeLabel: `${connections} ${connections === 1 ? "integration needs" : "integrations need"} you`,
    },
  ]
  return (
    <NavItems
      items={items}
      active={view === View.Connections ? View.Settings : view}
      onSelect={setView}
    />
  )
}

interface NavItem {
  view: View
  badge?: number
  /** Badge tone; neutral counts stay quiet. */
  tone?: Tone
  /** Accessible description of the badge. */
  badgeLabel?: string
  /** Small warning dot with this reason in the tooltip. */
  alert?: string | false
}

function NavItems({
  items,
  active,
  onSelect,
}: {
  items: NavItem[]
  active: View
  onSelect: (v: View) => void
}) {
  return (
    <SidebarMenu>
      {items.map(({ view: v, badge = 0, tone, badgeLabel, alert }) => {
        const { label, icon: Icon } = VIEW_META[v]
        const on = active === v
        return (
          <SidebarMenuItem key={v}>
            <SidebarMenuButton
              isActive={on}
              onClick={() => onSelect(v)}
              tooltip={alert ? `${label}: ${alert}` : label}
              aria-current={on ? "page" : undefined}
              className="h-8 text-[13px] data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground"
            >
              <span className="relative">
                <Icon className={cn("size-4", on && "text-brand")} />
                {alert && (
                  <ToneDot
                    tone="warning"
                    className="absolute -top-1 -right-1 size-2 ring-2 ring-sidebar"
                  />
                )}
              </span>
              <span>{label}</span>
            </SidebarMenuButton>
            {badge > 0 && (
              <SidebarMenuBadge
                aria-label={badgeLabel}
                title={badgeLabel}
                className={cn(
                  "rounded-full px-1.5 tabular-nums",
                  tone
                    ? cn(TONE_CLASS[tone], "border tone-soft")
                    : "text-muted-foreground"
                )}
              >
                {badge}
              </SidebarMenuBadge>
            )}
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )
}

function BotList() {
  const bots = useAppStore((s) => s.bots)
  const statuses = useAppStore((s) => s.statuses)
  const previews = useAppStore((s) => s.previews)
  const selected = useAppStore((s) => s.selectedBot)
  const select = useAppStore((s) => s.select)
  // One line under the avatars: who is busy right now, and who waits on you.
  const busy = bots.find((b) => statuses[b.id] && isBusy(statuses[b.id].status) && statuses[b.id].status !== BotStatus.Waiting)
  const waiting = bots.find((b) => statuses[b.id]?.status === BotStatus.Waiting)

  return (
    <CollapsibleSidebarGroup id="bots" label="Bots" count={bots.length}>
      <SidebarGroupContent className="flex flex-col gap-2 px-2 pb-1 group-data-[collapsible=icon]:px-0">
        <div className="flex flex-wrap gap-1.5 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center">
          {bots.map((b) => {
            const st = statuses[b.id]
            const label = `${b.name} · ${st && st.status !== BotStatus.Idle ? (st.activity ?? STATUS_META[st.status].label) : b.role}`
            return (
              <Tooltip key={b.id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={label}
                    aria-pressed={selected === b.id}
                    onClick={() => select(b.id)}
                    className={cn(
                      "relative rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                      selected === b.id && "ring-2 ring-brand ring-offset-2 ring-offset-sidebar"
                    )}
                  >
                    <BotAvatar bot={b} showStatus className="size-7 rounded-lg text-sm" />
                    {previews[b.id] && <GlobeIcon className="absolute -top-1 -right-1 size-3 rounded-full bg-sidebar text-info" />}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">{label}</TooltipContent>
              </Tooltip>
            )
          })}
        </div>
        {(busy || waiting) && (
          <p className="text-xs leading-snug text-muted-foreground group-data-[collapsible=icon]:hidden">
            {busy && (
              <>
                <span className="text-brand-ink">{busy.name}</span> {statuses[busy.id]?.activity ?? "working"}
              </>
            )}
            {busy && waiting && " · "}
            {waiting && (
              <>
                <span className="text-warning-ink">{waiting.name}</span> needs you
              </>
            )}
          </p>
        )}
      </SidebarGroupContent>
    </CollapsibleSidebarGroup>
  )
}

function FooterStatus() {
  const connected = useAppStore((s) => s.connected)
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <div className="flex items-center gap-2 px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="flex items-center gap-1.5">
            <ToneDot
              tone={connected ? "success" : "danger"}
              pulse={!connected}
            />
            <span className="group-data-[collapsible=icon]:hidden">
              {connected ? "Live" : "Reconnecting"}
            </span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="right">
          {connected
            ? "Connected to the Cox server"
            : "Server unreachable — retrying"}
        </TooltipContent>
      </Tooltip>
      <Button
        variant="ghost"
        size="icon-sm"
        className="ml-auto group-data-[collapsible=icon]:ml-0"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        aria-label={
          resolvedTheme === "dark"
            ? "Switch to light theme"
            : "Switch to dark theme"
        }
      >
        {resolvedTheme === "dark" ? <SunIcon /> : <MoonIcon />}
      </Button>
    </div>
  )
}
