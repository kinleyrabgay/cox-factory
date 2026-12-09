"use client"

import { ArrowLeftIcon } from "lucide-react"
import { View } from "@/lib/constants"
import { useAppStore } from "@/lib/store/app-store"
import { cn } from "@/lib/utils"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { SECTIONS, SECTION_GROUPS } from "../lib/constants"
import { jumpToSection, useSettingsNav } from "../lib/settings-nav"

const META = new Map(SECTIONS.map((s) => [s.id, s]))

/** While Settings is open the app sidebar shows its sections, grouped, with a way back to the app. */
export function SettingsBackButton({ onBack }: { onBack?: () => void } = {}) {
  const setView = useAppStore((s) => s.setView)
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton onClick={() => (onBack ? onBack() : setView(View.Team))} tooltip="Back to the app" className="h-8 text-[13px] text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" />
          <span>Back to the app</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

/** `groups`: the sections to offer (the BA UI shows fewer); all of them by default. */
export function SettingsSidebarNav({ groups = SECTION_GROUPS }: { groups?: typeof SECTION_GROUPS } = {}) {
  const active = useSettingsNav((s) => s.active)
  return (
    <nav aria-label="Settings sections">
      {groups.map((g) => (
        <SidebarGroup key={g.label} className="py-1">
          <SidebarGroupLabel>{g.label}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {g.ids.map((id) => {
                const meta = META.get(id)!
                const on = active === id
                const Icon = meta.icon
                return (
                  <SidebarMenuItem key={id}>
                    <SidebarMenuButton
                      isActive={on}
                      aria-current={on ? "true" : undefined}
                      onClick={() => jumpToSection(id)}
                      tooltip={meta.label}
                      className="h-8 text-[13px] data-[active=true]:font-medium"
                    >
                      <Icon className={cn("size-4", on && "text-brand")} />
                      <span>{meta.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </nav>
  )
}
