"use client"

import { FolderKanbanIcon, SettingsIcon } from "lucide-react"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { TokenGate } from "@/components/layout/token-gate"
import { PAGE_ACTIONS_ID } from "@/components/layout/page-actions"
import { AppearanceEffects } from "@/features/appearance/components/appearance-effects"
import { DEFAULT_APPEARANCE, type Appearance } from "@/features/appearance/lib/appearance"
import { NotificationEffects } from "@/features/inbox/hooks/use-notification-effects"
import { InboxButton } from "@/features/inbox/components/inbox-button"
import { UsageMeter } from "@/features/usage/components/usage-meter"
import { BA_NAV, BaSidebar } from "./ba-sidebar"
import { BaPage } from "./ba-pages"
import { BaRouteSync } from "./ba-route-sync"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"

/** Until you pick a look in Settings → Appearance, BA opens on the time-of-day wallpaper behind glass. */
const BA_APPEARANCE: Appearance = { ...DEFAULT_APPEARANCE, wallpaper: "time" }

/** Same header as the dev UI: sidebar toggle, page title, the page's actions, then spend and alerts. */
function BaTopBar() {
  const view = useBaStore((s) => s.view)
  const nav = BA_NAV.find((n) => n.view === view)
  const label = view === BaView.Settings ? "Settings" : view === BaView.Projects ? "Projects" : (nav?.label ?? "")
  const Icon = view === BaView.Settings ? SettingsIcon : view === BaView.Projects ? FolderKanbanIcon : nav?.icon
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b px-3">
      <div className="flex min-w-0 items-center gap-1.5">
        <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
        <Separator orientation="vertical" className="mx-1 h-4! data-[orientation=vertical]:self-center" />
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
          {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
          <h1 className="truncate font-medium tracking-tight" title={nav?.hint}>
            {label}
          </h1>
        </nav>
      </div>
      <div id={PAGE_ACTIONS_ID} className="ml-auto flex items-center gap-2 empty:hidden" />
      <div className="ml-auto flex items-center gap-1.5 [#page-actions:not(:empty)+&]:ml-0">
        <div className="flex h-9 items-center gap-0.5 rounded-full border bg-surface px-1 [&>button:not(.tone-soft)]:h-7 [&>button:not(.tone-soft)]:border-0 [&>button:not(.tone-soft)]:bg-transparent [&>button:not(.tone-soft)]:shadow-none">
          <ErrorBoundary label="Usage" compact fallback={null}>
            <UsageMeter />
          </ErrorBoundary>
          <ErrorBoundary label="Alerts" compact fallback={null}>
            <InboxButton />
          </ErrorBoundary>
        </div>
      </div>
    </header>
  )
}

/**
 * The business-analysis UI (`#/ba/...`): projects, stories, the GitHub board, the wiki and the
 * Business Analyst's chat. Same server, components, look and session as the dev UI; its own nav and route.
 */
export function BaShell() {
  return (
    <TokenGate>
      <SidebarProvider className="h-svh" style={{ "--sidebar-width": "19.5rem" } as React.CSSProperties}>
        <BaSidebar />
        <SidebarInset className="min-w-0 overflow-hidden md:border md:peer-data-[variant=inset]:h-[calc(100svh-1rem)]">
          <BaTopBar />
          <div className="relative flex min-h-0 flex-1 flex-col">
            <BaPage />
          </div>
        </SidebarInset>
        <BaRouteSync />
        <NotificationEffects />
        <AppearanceEffects fallback={BA_APPEARANCE} />
      </SidebarProvider>
    </TokenGate>
  )
}
