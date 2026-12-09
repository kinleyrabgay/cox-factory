"use client"

import { useEffect } from "react"
import { useTheme } from "next-themes"
import { toast } from "sonner"
import {
  BookOpenIcon,
  CircleCheckBigIcon,
  FileTextIcon,
  KanbanSquareIcon,
  MessageSquareIcon,
  MoonIcon,
  PlusIcon,
  SettingsIcon,
  SunIcon,
  UsersIcon,
} from "lucide-react"
import { BotStatus } from "@shared"
import { STATUS_META, isBusy } from "@/lib/constants"
import { useAppStore } from "@/lib/store/app-store"
import { cn } from "@/lib/utils"
import { LogoMark } from "@/components/kit/logo"
import { ToneDot } from "@/components/kit/badge"
import { BotAvatar } from "@/components/shared/bot-avatar"
import { CollapsibleSidebarGroup } from "@/components/shared/collapsible-sidebar-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { openBaProject, useBaProjects } from "@/features/ba/lib/ba-api"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"
import { BaProjectSwitcher } from "./ba-project-switcher"
import { SettingsBackButton, SettingsSidebarNav } from "@/features/settings/components/settings-sidebar"
import { BA_SECTION_GROUPS } from "@/features/settings/lib/constants"

export const BA_NAV: { view: BaView; label: string; icon: React.ComponentType<{ className?: string }>; hint: string }[] = [
  { view: BaView.Stories, label: "Stories", icon: FileTextIcon, hint: "Write and refine stories with the Business Analyst" },
  { view: BaView.Board, label: "Board", icon: KanbanSquareIcon, hint: "The GitHub Projects board" },
  { view: BaView.Asana, label: "Asana", icon: CircleCheckBigIcon, hint: "The linked Asana project" },
  { view: BaView.Team, label: "Team", icon: UsersIcon, hint: "Who has work and who is free" },
  { view: BaView.Wiki, label: "Wiki", icon: BookOpenIcon, hint: "The GitHub wiki of your repos" },
  { view: BaView.Chat, label: "Chat", icon: MessageSquareIcon, hint: "Talk to the Business Analyst" },
]

/** One square rail button with a tooltip on the right (same look as the dev rail). */
function RailButton({ label, active, onClick, className, children }: { label: string; active?: boolean; onClick?: () => void; className?: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-current={active ? "page" : undefined}
          onClick={onClick}
          className={cn(
            "relative grid size-9 shrink-0 place-items-center rounded-[11px] text-muted-foreground transition-colors outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60",
            active && "bg-sidebar-accent text-brand",
            className
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

/** The left rail: every BA project as a tile (this one ringed), new project, settings, theme and live status. */
function BaRail() {
  const view = useBaStore((s) => s.view)
  const go = useBaStore((s) => s.go)
  const connected = useAppStore((s) => s.connected)
  const { projects, load } = useBaProjects()
  const { resolvedTheme, setTheme } = useTheme()
  useEffect(() => {
    void load()
  }, [load])
  const open = (root: string, name: string) => {
    const pending = toast.loading(`Opening ${name}…`)
    openBaProject(root).catch((e: Error) => toast.error(`Couldn't open ${name}`, { id: pending, description: e.message }))
  }
  return (
    <nav aria-label="Projects" className="flex w-14 shrink-0 flex-col items-center gap-2 border-r border-sidebar-border py-3 group-data-[collapsible=icon]:hidden">
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label="All projects" onClick={() => go(BaView.Projects)} className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
            <LogoMark className="size-8" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">All projects</TooltipContent>
      </Tooltip>
      <span className="my-1 h-px w-6 bg-sidebar-border" />
      {projects.map((p) => (
        <RailButton
          key={p.root}
          label={`${p.name}${p.current ? " · this window" : p.exists ? "" : " · missing"}`}
          active={p.current}
          onClick={() => !p.current && p.exists && open(p.root, p.name)}
          className={cn("text-[13px] font-semibold", p.current ? "bg-brand/20 text-brand-ink ring-2 ring-brand ring-offset-2 ring-offset-sidebar" : "bg-sidebar-accent", !p.exists && "opacity-50")}
        >
          {p.name.slice(0, 1).toUpperCase()}
        </RailButton>
      ))}
      <RailButton label="New project…" onClick={() => go(BaView.Projects, ["new"])} className="border border-dashed border-sidebar-border">
        <PlusIcon className="size-4" />
      </RailButton>
      <div className="flex-1" />
      <RailButton label="Settings" active={view === BaView.Settings} onClick={() => go(BaView.Settings)}>
        <SettingsIcon className="size-[18px]" />
      </RailButton>
      <RailButton label={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
        {resolvedTheme === "dark" ? <SunIcon className="size-[18px]" /> : <MoonIcon className="size-[18px]" />}
      </RailButton>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="grid size-9 place-items-center" aria-label={connected ? "Live" : "Reconnecting"}>
            <ToneDot tone={connected ? "success" : "danger"} pulse={!connected} />
          </span>
        </TooltipTrigger>
        <TooltipContent side="right">{connected ? "Connected to the Cox server" : "Server unreachable — retrying"}</TooltipContent>
      </Tooltip>
    </nav>
  )
}

function BaNav() {
  const view = useBaStore((s) => s.view)
  const go = useBaStore((s) => s.go)
  const hasAsana = useAppStore((s) => !!s.info?.config.links?.some((l) => l.kind === "asana"))
  return (
    <SidebarGroup className="py-1">
      <SidebarGroupContent>
        <SidebarMenu>
          {BA_NAV.filter((n) => n.view !== BaView.Asana || hasAsana).map(({ view: v, label, icon: Icon, hint }) => {
            const on = view === v
            return (
              <SidebarMenuItem key={v}>
                <SidebarMenuButton
                  isActive={on}
                  onClick={() => go(v)}
                  tooltip={hint}
                  aria-current={on ? "page" : undefined}
                  className="h-8 text-[13px] data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground"
                >
                  <Icon className={cn("size-4", on && "text-brand")} />
                  <span>{label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

/** The BA bots as avatars; clicking one opens its chat. */
function BaBots() {
  const bots = useAppStore((s) => s.bots)
  const statuses = useAppStore((s) => s.statuses)
  const go = useBaStore((s) => s.go)
  const view = useBaStore((s) => s.view)
  const parts = useBaStore((s) => s.parts)
  const busy = bots.find((b) => statuses[b.id] && isBusy(statuses[b.id].status) && statuses[b.id].status !== BotStatus.Waiting)
  const waiting = bots.find((b) => statuses[b.id]?.status === BotStatus.Waiting)
  return (
    <CollapsibleSidebarGroup id="ba-bots" label="Bots" count={bots.length}>
      <SidebarGroupContent className="flex flex-col gap-2 px-2 pb-1 group-data-[collapsible=icon]:px-0">
        <div className="flex flex-wrap gap-1.5 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center">
          {bots.map((b) => {
            const st = statuses[b.id]
            const label = `${b.name} · ${st && st.status !== BotStatus.Idle ? (st.activity ?? STATUS_META[st.status].label) : b.role}`
            const on = view === BaView.Chat && (parts[0] ?? bots.find((x) => x.role === "analyst")?.id) === b.id
            return (
              <Tooltip key={b.id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={label}
                    aria-pressed={on}
                    onClick={() => go(BaView.Chat, [b.id])}
                    className={cn("relative rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/60", on && "ring-2 ring-brand ring-offset-2 ring-offset-sidebar")}
                  >
                    <BotAvatar bot={b} showStatus className="size-7 rounded-lg text-sm" />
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

/** Same layout as the dev sidebar: project rail, then the project switcher, nav and bots. */
export function BaSidebar() {
  // While Settings is open the sidebar shows its sections, as in the dev UI.
  const settings = useBaStore((s) => s.view === BaView.Settings)
  const go = useBaStore((s) => s.go)
  return (
    <Sidebar variant="inset" collapsible="icon" className="p-0 [&>[data-slot=sidebar-inner]]:flex-row">
      <BaRail />
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-2 pr-1 pl-1.5 group-data-[collapsible=icon]:p-2">
        <SidebarHeader className="gap-1.5 pb-1">
          <BaProjectSwitcher />
        </SidebarHeader>
        <SidebarContent className="gap-0">
          {settings ? (
            <>
              <SidebarGroup className="py-1">
                <SettingsBackButton onBack={() => go(BaView.Stories)} />
              </SidebarGroup>
              <SettingsSidebarNav groups={BA_SECTION_GROUPS} />
            </>
          ) : (
            <>
              <BaNav />
              <BaBots />
            </>
          )}
        </SidebarContent>
      </div>
      <SidebarRail />
    </Sidebar>
  )
}
