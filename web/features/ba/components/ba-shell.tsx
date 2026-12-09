"use client"

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { TokenGate } from "@/components/layout/token-gate"
import { AppearanceEffects } from "@/features/appearance/components/appearance-effects"
import { NotificationEffects } from "@/features/inbox/hooks/use-notification-effects"
import { BA_NAV } from "./ba-sidebar"
import { BaSidebar } from "./ba-sidebar"
import { BaPage } from "./ba-pages"
import { BaRouteSync } from "./ba-route-sync"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"

function BaTopBar() {
  const view = useBaStore((s) => s.view)
  const label = view === BaView.Settings ? "Settings" : (BA_NAV.find((n) => n.view === view)?.label ?? "")
  return (
    <header className="flex h-12 shrink-0 items-center border-b px-4">
      <h1 className="text-sm font-semibold">{label}</h1>
    </header>
  )
}

/**
 * The business-analysis UI (`#/ba/...`): projects, stories, the GitHub board, the wiki and the
 * Business Analyst's chat. Same server, components and session as the dev UI; its own nav and route.
 */
export function BaShell() {
  return (
    <TokenGate>
      <SidebarProvider className="h-svh" style={{ "--sidebar-width": "15rem" } as React.CSSProperties}>
        <BaSidebar />
        <SidebarInset className="min-w-0 overflow-hidden md:border md:peer-data-[variant=inset]:h-[calc(100svh-1rem)]">
          <BaTopBar />
          <div className="flex min-h-0 flex-1 flex-col">
            <BaPage />
          </div>
        </SidebarInset>
        <BaRouteSync />
        <NotificationEffects />
        <AppearanceEffects />
      </SidebarProvider>
    </TokenGate>
  )
}
