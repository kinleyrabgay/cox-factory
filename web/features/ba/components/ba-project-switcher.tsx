"use client"

import { useEffect } from "react"
import { toast } from "sonner"
import { CheckIcon, ChevronsUpDownIcon, FolderKanbanIcon, PlusIcon } from "lucide-react"
import { useAppStore } from "@/lib/store/app-store"
import { SidebarMenuButton } from "@/components/ui/sidebar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { openBaProject, useBaProjects } from "@/features/ba/lib/ba-api"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"

/** The open BA project, and a menu to switch to another (its own Cox server) or manage them. */
export function BaProjectSwitcher() {
  const info = useAppStore((s) => s.info)
  const { projects, load } = useBaProjects()
  const go = useBaStore((s) => s.go)
  useEffect(() => {
    void load()
  }, [load])
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
          <div className="grid size-8 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
            <FolderKanbanIcon className="size-4" />
          </div>
          <div className="grid min-w-0 flex-1 text-left leading-tight">
            <span className="truncate text-sm font-semibold">{info?.name ?? "Project"}</span>
            <span className="truncate text-xs text-muted-foreground">Business analysis</span>
          </div>
          <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Projects</DropdownMenuLabel>
        {projects.map((p) => (
          <DropdownMenuItem
            key={p.root}
            disabled={!p.exists}
            onSelect={() => {
              if (p.current) return
              toast.message(`Opening ${p.name}…`)
              openBaProject(p.root).catch((e) => toast.error((e as Error).message))
            }}
          >
            <span className="truncate">{p.name}</span>
            {p.current && <CheckIcon className="ml-auto" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => go(BaView.Projects)}>
          <PlusIcon /> New or add a project…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
