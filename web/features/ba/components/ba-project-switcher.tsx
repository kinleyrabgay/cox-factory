"use client"

import { useEffect } from "react"
import { toast } from "sonner"
import {
  CheckIcon,
  ChevronsUpDownIcon,
  FolderKanbanIcon,
  PlusIcon,
} from "lucide-react"
import { useAppStore } from "@/lib/store/app-store"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { LogoMark } from "@/components/kit/logo"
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
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="h-11 gap-2 px-1.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0.5! data-[state=open]:bg-sidebar-accent"
            >
              {/* The rail shows the logo; it comes back here when the sidebar collapses to icons. */}
              <LogoMark className="hidden size-7! shrink-0 group-data-[collapsible=icon]:block" />
              <div className="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-[13px] font-semibold tracking-tight">
                  {info?.name ?? "Project"}
                </span>
                <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                  <FolderKanbanIcon className="size-3 shrink-0" />
                  <span className="truncate">Business analysis</span>
                </span>
              </div>
              <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground group-data-[collapsible=icon]:hidden" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="bottom" className="w-72">
            <DropdownMenuLabel>Projects</DropdownMenuLabel>
            {projects.map((p) => (
              <DropdownMenuItem
                key={p.root}
                disabled={!p.exists}
                onSelect={() => {
                  if (p.current) return
                  toast.message(`Opening ${p.name}…`)
                  openBaProject(p.root).catch((e) =>
                    toast.error((e as Error).message)
                  )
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
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
