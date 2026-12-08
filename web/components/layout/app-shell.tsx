"use client"

import { View } from "@/lib/constants"
import { useAppStore } from "@/lib/store/app-store"
import { cn } from "@/lib/utils"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { PreviewHost } from "@/features/browser/components/preview-host"
import { NotificationEffects } from "@/features/inbox/hooks/use-notification-effects"
import { TeamCanvas } from "@/features/team/components/team-canvas"
import { HomePage } from "@/features/workspaces/components/home-page"
import { useIsMember } from "@/features/room/lib/room-store"
import { AppSidebar } from "./app-sidebar"
import { CommandPalette } from "./command-palette"
import { AutomationEditors } from "@/features/automation/components/automation-editors"
import { RouteSync } from "./route-sync"
import { AppearanceEffects } from "@/features/appearance/components/appearance-effects"
import { TokenGate } from "./token-gate"
import { TopBar } from "./top-bar"
import { InspectorDock, Workspace } from "./workspace"

export function AppShell() {
  const view = useAppStore((s) => s.view)
  // On Team the canvas is the page: it fills the window and everything else floats over it.
  const fullCanvas = view === View.Team
  // Home is a full-window picker: no sidebar or top bar. Teammates in a shared room never get it.
  const member = useIsMember()
  const home = view === View.Home && !member

  return (
    <TokenGate>
      {/* Project rail (3.5rem) plus the project nav. */}
      <SidebarProvider className="h-svh" style={{ "--sidebar-width": "19.5rem" } as React.CSSProperties}>
        {home && (
          <ErrorBoundary label="Home">
            <HomePage />
          </ErrorBoundary>
        )}
        {!home && <AppSidebar />}
        {!home && (
          // The page is an inset panel beside the sidebar (rounded, bordered). On Team the canvas fills
          // the page column and the header and composer float over it.
          <SidebarInset className="min-w-0 overflow-hidden md:border md:peer-data-[variant=inset]:h-[calc(100svh-1rem)]">
            {/* The page column (top bar, page, command bar) beside the docked Inspector, which runs the
                panel's full height so the top bar and the Team canvas stop at its edge. */}
            <div className="flex min-h-0 flex-1">
              <div className="relative flex min-w-0 flex-1 flex-col">
                {fullCanvas && (
                  <div className="absolute inset-0 z-0">
                    <ErrorBoundary label="Team">
                      <TeamCanvas fullBleed />
                    </ErrorBoundary>
                  </div>
                )}
                <div className={cn("relative z-10 flex min-h-0 flex-1 flex-col", fullCanvas && "pointer-events-none")}>
                  <TopBar floating={fullCanvas} />
                  <Workspace />
                </div>
              </div>
              <InspectorDock />
            </div>
          </SidebarInset>
        )}
        <PreviewHost />
        <NotificationEffects />
        <CommandPalette />
        <AutomationEditors />
        <RouteSync />
        <AppearanceEffects />
      </SidebarProvider>
    </TokenGate>
  )
}
