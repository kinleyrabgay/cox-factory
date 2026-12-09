"use client"

import { useEffect, useState } from "react"
import {
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SunIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { toast } from "sonner"
import type { ProjectSummary } from "@shared"
import { View } from "@/lib/constants"
import { workspaceApi } from "@/lib/api/endpoints"
import { useAppStore } from "@/lib/store/app-store"
import { useNeedsYou } from "@/hooks/use-needs-you"
import { cn } from "@/lib/utils"
import { LogoMark } from "@/components/kit/logo"
import { ToneDot } from "@/components/kit/badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

/** One square rail button with a tooltip on the right. */
function RailButton({
  label,
  active,
  onClick,
  className,
  children,
}: {
  label: string
  active?: boolean
  onClick?: () => void
  className?: string
  children: React.ReactNode
}) {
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

/**
 * The left rail: Home, every project as a tile (this one ringed in brand), new project, then
 * search, settings, theme and the live status. Picking another project opens its server, as the
 * project switcher does.
 */
export function ProjectRail() {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const setPalette = useAppStore((s) => s.setPaletteOpen)
  const showSettings = useAppStore((s) => s.showSettings)
  const connected = useAppStore((s) => s.connected)
  const { connections } = useNeedsYou()
  const { resolvedTheme, setTheme } = useTheme()
  const [projects, setProjects] = useState<ProjectSummary[]>([])

  useEffect(() => {
    let live = true
    workspaceApi
      .list()
      .then((v) => live && setProjects(v.workspaces.flatMap((w) => w.projects)))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  const open = (p: ProjectSummary) => {
    if (p.current) return
    const ref = `${p.workspace}/${p.name}`
    const pending = toast.loading(`Opening ${ref}…`)
    workspaceApi
      .open(ref)
      .then((out) => {
        toast.dismiss(pending)
        if (out.url) window.location.assign(out.url)
      })
      .catch((e: Error) =>
        toast.error(`Couldn't open ${ref}`, {
          id: pending,
          description: e.message,
        })
      )
  }

  const settingsOn = view === View.Settings || view === View.Connections

  return (
    <nav
      aria-label="Projects"
      className="flex w-14 shrink-0 flex-col items-center gap-2 border-r border-sidebar-border py-3 group-data-[collapsible=icon]:hidden"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="All workspaces"
            onClick={() => setView(View.Home)}
            className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <LogoMark className="size-8" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">All workspaces</TooltipContent>
      </Tooltip>
      <span className="my-1 h-px w-6 bg-sidebar-border" />

      {projects.map((p) => (
        <RailButton
          key={`${p.workspace}/${p.name}`}
          label={`${p.workspace}/${p.name}${p.current ? " · this window" : p.running ? " · running" : ""}`}
          active={p.current}
          onClick={() => open(p)}
          className={cn(
            "text-[13px] font-semibold",
            p.current
              ? "bg-brand/20 text-brand-ink ring-2 ring-brand ring-offset-2 ring-offset-sidebar"
              : "bg-sidebar-accent"
          )}
        >
          {p.name.slice(0, 1).toUpperCase()}
          {p.running && !p.current && (
            <ToneDot
              tone="success"
              className="absolute -top-0.5 -right-0.5 size-2.5 ring-2 ring-sidebar"
            />
          )}
        </RailButton>
      ))}
      {
        <RailButton
          label="New project…"
          onClick={() => showSettings("workspace")}
          className="border border-dashed border-sidebar-border"
        >
          <PlusIcon className="size-4" />
        </RailButton>
      }

      <div className="flex-1" />

      <RailButton
        label="Search and commands (⌘K)"
        onClick={() => setPalette(true)}
      >
        <SearchIcon className="size-[18px]" />
      </RailButton>
      {
        <RailButton
          label={
            connections
              ? `Settings · ${connections} ${connections === 1 ? "integration needs" : "integrations need"} you`
              : "Settings"
          }
          active={settingsOn}
          onClick={() => setView(View.Settings)}
        >
          <SettingsIcon className="size-[18px]" />
          {connections > 0 && (
            <ToneDot
              tone="warning"
              className="absolute top-1.5 right-1.5 size-2 ring-2 ring-sidebar"
            />
          )}
        </RailButton>
      }
      <RailButton
        label={
          resolvedTheme === "dark"
            ? "Switch to light theme"
            : "Switch to dark theme"
        }
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      >
        {resolvedTheme === "dark" ? (
          <SunIcon className="size-[18px]" />
        ) : (
          <MoonIcon className="size-[18px]" />
        )}
      </RailButton>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className="grid size-9 place-items-center"
            aria-label={connected ? "Live" : "Reconnecting"}
          >
            <ToneDot
              tone={connected ? "success" : "danger"}
              pulse={!connected}
            />
          </span>
        </TooltipTrigger>
        <TooltipContent side="right">
          {connected
            ? "Connected to the Cox server"
            : "Server unreachable — retrying"}
        </TooltipContent>
      </Tooltip>
    </nav>
  )
}
