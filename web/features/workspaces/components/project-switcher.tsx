"use client"

import { useState } from "react"
import {
  CheckIcon,
  ChevronsUpDownIcon,
  FolderGit2Icon,
  FolderPlusIcon,
  GitBranchIcon,
  HouseIcon,
  LayersIcon,
  Settings2Icon,
} from "lucide-react"
import { toast } from "sonner"
import { APP_NAME, type WorkspacesView } from "@shared"
import { View } from "@/lib/constants"
import { workspaceApi } from "@/lib/api/endpoints"
import { useAppStore } from "@/lib/store/app-store"
import { LogoMark } from "@/components/kit/logo"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useWorkspaceStore } from "../lib/workspace-store"

/**
 * Sidebar header: which workspace and project this server runs, and a menu of every workspace's
 * projects. Cox runs one project per server, so picking another opens its server (started in the
 * background when it isn't running).
 */
export function ProjectSwitcher() {
  const info = useAppStore((s) => s.info)
  const showSettings = useAppStore((s) => s.showSettings)
  const setView = useAppStore((s) => s.setView)
  const project = useWorkspaceStore((s) => s.workspace)
  const [all, setAll] = useState<WorkspacesView | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = (open: boolean) => {
    if (!open) return
    workspaceApi
      .list()
      .then((v) => (setAll(v), setError(null)))
      .catch((e: Error) => setError(e.message))
  }

  const pick = (ref: string) => {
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

  const header = (
    <SidebarMenuButton
      size="lg"
      title={
        project
          ? `${project.workspace}/${project.name} · ${project.repos.map((r) => r.id).join(", ")}`
          : undefined
      }
      className={
        "h-12 gap-2 px-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0.5! data-[state=open]:bg-sidebar-accent"
      }
    >
      {/* The rail shows the logo; it comes back here when the sidebar collapses to icons. */}
      <LogoMark className="hidden size-7! shrink-0 group-data-[collapsible=icon]:block" />
      <div className="grid min-w-0 flex-1 text-left leading-tight">
        <span className="truncate text-[13px] font-semibold tracking-tight">
          {project ? project.name : (info?.name ?? APP_NAME)}
        </span>
        <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          {project ? (
            <>
              <LayersIcon className="size-3 shrink-0" />
              <span className="truncate">{project.workspace}</span>
              <span className="shrink-0 tabular-nums">
                · {project.repos.length}
              </span>
            </>
          ) : (
            <>
              <span className="truncate">Folder, no project</span>
              {info?.branch && (
                <>
                  <GitBranchIcon className="size-3 shrink-0" />
                  <span className="truncate font-mono">{info.branch}</span>
                </>
              )}
            </>
          )}
        </span>
      </div>
      <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground group-data-[collapsible=icon]:hidden" />
    </SidebarMenuButton>
  )

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        {
          <DropdownMenu onOpenChange={load}>
            <DropdownMenuTrigger asChild>{header}</DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="bottom" className="w-72">
              <DropdownMenuItem onSelect={() => setView(View.Home)}>
                <HouseIcon /> All workspaces
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {error ? (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  {error}
                </p>
              ) : !all ? (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  Loading…
                </p>
              ) : all.workspaces.length === 0 ? (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  No workspaces yet. Create a project to start one.
                </p>
              ) : (
                all.workspaces.map((w, i) => (
                  <DropdownMenuGroup key={w.name}>
                    {i > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <LayersIcon className="size-3" /> {w.name}
                    </DropdownMenuLabel>
                    {w.projects.length === 0 && (
                      <p className="px-2 pb-1.5 text-xs text-muted-foreground">
                        No projects
                      </p>
                    )}
                    {w.projects.map((p) => (
                      <DropdownMenuItem
                        key={p.name}
                        disabled={p.current}
                        onSelect={() => pick(`${p.workspace}/${p.name}`)}
                        className="gap-2"
                      >
                        <FolderGit2Icon className="text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{p.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {p.repos.map((r) => r.id).join(", ")}
                          </span>
                        </span>
                        {p.current && <CheckIcon className="text-foreground" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                ))
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => showSettings("workspace")}>
                <FolderPlusIcon /> New project…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => showSettings("workspace")}>
                <Settings2Icon /> Manage workspaces
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
