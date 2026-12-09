"use client"

import { useEffect } from "react"
import { CircleCheckBigIcon } from "lucide-react"
import { useAppStore } from "@/lib/store/app-store"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { SettingsSection } from "@/features/settings/lib/constants"
import { useSettingsNav } from "@/features/settings/lib/settings-nav"
import { useAsanaStore } from "@/features/ba/lib/asana-api"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"
import { AsanaBoard } from "./asana-board"
import { AsanaConnect } from "./asana-connect"
import { AsanaInspector } from "./asana-inspector"

/** `#/ba/asana[/<taskGid>]`: the Asana project as a kanban, with the open task docked on the right. */
export function AsanaPage() {
  const hasLink = useAppStore((s) => !!s.info?.config.links?.some((l) => l.kind === "asana"))
  const status = useAsanaStore((s) => s.status)
  const error = useAsanaStore((s) => s.error)
  const projects = useAsanaStore((s) => s.projects)
  const active = useAsanaStore((s) => s.active)
  const gid = useBaStore((s) => s.parts[0] ?? null)
  const go = useBaStore((s) => s.go)

  useEffect(() => {
    if (hasLink) void useAsanaStore.getState().loadStatus()
  }, [hasLink])

  const open = (g: string | null) => go(BaView.Asana, g ? [g] : [])

  if (!hasLink)
    return (
      <div className="absolute inset-0 grid place-items-center p-6">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><CircleCheckBigIcon /></EmptyMedia>
            <EmptyTitle>No Asana project linked</EmptyTitle>
            <EmptyDescription>Add your Asana project URL under Settings → Links and it shows up here.</EmptyDescription>
          </EmptyHeader>
          <Button size="sm" variant="outline" onClick={() => (useSettingsNav.getState().setActive(SettingsSection.Links), go(BaView.Settings))}>Open Links</Button>
        </Empty>
      </div>
    )

  return (
    <div className="absolute inset-0 flex min-h-0">
      <div className="relative min-w-0 flex-1">
        <ErrorBoundary label="Asana">
          {!status ? (
            <p className="p-6 text-[13px] text-muted-foreground">{error ?? "Loading Asana…"}</p>
          ) : !status.connected ? (
            <AsanaConnect />
          ) : (
            <AsanaBoard openGid={gid} onOpen={open} />
          )}
        </ErrorBoundary>
      </div>
      {gid && status?.connected && (
        <aside className="flex w-[min(520px,45%)] shrink-0 flex-col border-l bg-background">
          <ErrorBoundary label="Task">
            <AsanaInspector key={gid} gid={gid} project={projects.find((p) => p.gid === active)} onClose={() => open(null)} />
          </ErrorBoundary>
        </aside>
      )}
    </div>
  )
}
