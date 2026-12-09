"use client"

import {
  BookOpenIcon,
  FileTextIcon,
  FolderKanbanIcon,
  KanbanSquareIcon,
  MessageSquareIcon,
  SettingsIcon,
} from "lucide-react"
import { useAppStore } from "@/lib/store/app-store"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"

export const BA_NAV: { view: BaView; label: string; icon: React.ComponentType<{ className?: string }>; hint: string }[] = [
  { view: BaView.Projects, label: "Projects", icon: FolderKanbanIcon, hint: "Your BA projects and their GitHub links" },
  { view: BaView.Stories, label: "Stories", icon: FileTextIcon, hint: "Write and refine stories with the Business Analyst" },
  { view: BaView.Board, label: "Board", icon: KanbanSquareIcon, hint: "The GitHub Projects board" },
  { view: BaView.Wiki, label: "Wiki", icon: BookOpenIcon, hint: "The GitHub wiki of your repos" },
  { view: BaView.Chat, label: "Chat", icon: MessageSquareIcon, hint: "Talk to the Business Analyst" },
]

export function BaSidebar() {
  const view = useBaStore((s) => s.view)
  const go = useBaStore((s) => s.go)
  const info = useAppStore((s) => s.info)
  const item = (v: BaView, label: string, Icon: React.ComponentType<{ className?: string }>, hint: string) => (
    <SidebarMenuItem key={v}>
      <SidebarMenuButton isActive={view === v} tooltip={hint} onClick={() => go(v)}>
        <Icon />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader className="gap-0.5 px-3 pt-3 pb-1 group-data-[collapsible=icon]:px-1">
        <div className="truncate text-sm font-semibold group-data-[collapsible=icon]:hidden">{info?.name ?? "Project"}</div>
        <div className="text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">Business analysis</div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>{BA_NAV.map((n) => item(n.view, n.label, n.icon, n.hint))}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>{item(BaView.Settings, "Settings", SettingsIcon, "Models, budgets, bots and GitHub")}</SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
