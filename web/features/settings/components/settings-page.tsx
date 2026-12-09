"use client"

import { Fragment, useEffect, useRef } from "react"
import { useAppStore } from "@/lib/store/app-store"
import { Skeleton } from "@/components/ui/skeleton"
import { UserIcon, UsersIcon } from "lucide-react"
import { PageActions } from "@/components/layout/page-actions"
import { Segmented } from "@/components/kit/segmented"
import { SECTIONS, SettingsSection } from "../lib/constants"
import { useSettingsNav } from "../lib/settings-nav"
import { useSaveScope, type SaveScope } from "../lib/scope"
import { RunnerSection } from "./runner-section"
import { RemoteSection } from "./remote-section"
import { AlertsSection } from "./alerts-section"
import { DataSection } from "./data-section"
import { GeneralSection } from "./general-section"
import { BudgetsSection } from "./budgets-section"
import { IntegrationsSection } from "./integrations-section"
import { SecuritySection } from "./security-section"
import { ContextSection } from "./context-section"
import { AutopilotSettingsSection, ProofSection, QualitySection } from "./proof-section"
import { PacksSection } from "@/features/packs/components/packs-section"
import { TeamRoomSection } from "@/features/room/components/team-room-section"
import { ProvidersSection } from "@/features/engine/components/providers-section"
import { WorkspaceSection } from "@/features/workspaces/components/workspace-section"
import { AppearanceSection } from "@/features/appearance/components/appearance-section"
import { LinksSection } from "@/features/ba/components/links-section"

/** Order the page renders sections in; matches the sidebar groups so the scroll spy reads top to bottom. */
const RENDER: Record<SettingsSection, () => React.ReactNode> = {
  [SettingsSection.General]: () => <GeneralSection />,
  [SettingsSection.Workspace]: () => <WorkspaceSection />,
  [SettingsSection.Room]: () => <TeamRoomSection />,
  [SettingsSection.Remote]: () => <RemoteSection />,
  [SettingsSection.Runner]: () => <RunnerSection />,
  [SettingsSection.Providers]: () => <ProvidersSection />,
  [SettingsSection.Budgets]: () => <BudgetsSection />,
  [SettingsSection.Context]: () => <ContextSection />,
  [SettingsSection.Packs]: () => <PacksSection />,
  [SettingsSection.Security]: () => <SecuritySection />,
  [SettingsSection.Proof]: () => <ProofSection />,
  [SettingsSection.Quality]: () => <QualitySection />,
  [SettingsSection.Autopilot]: () => <AutopilotSettingsSection />,
  [SettingsSection.Appearance]: () => <AppearanceSection />,
  [SettingsSection.Alerts]: () => <AlertsSection />,
  [SettingsSection.Integrations]: () => <IntegrationsSection />,
  [SettingsSection.Data]: () => <DataSection />,
  [SettingsSection.Links]: () => <LinksSection />,
}

/**
 * Settings: one section at a time, so every page is short. The section list lives in the app
 * sidebar while Settings is open (see SettingsSidebar). Follows `#/settings/<section>`.
 */
export function SettingsPage() {
  const loaded = useAppStore((s) => s.settings !== null)
  const target = useAppStore((s) => s.settingsSection)
  const active = useSettingsNav((s) => s.active)
  const setActive = useSettingsNav((s) => s.setActive)
  const scroller = useRef<HTMLDivElement>(null)

  // Deep link (route or a "Fix in Settings" button) picks the section; unknown ids keep the current one.
  useEffect(() => {
    if (target && SECTIONS.some((x) => x.id === target)) setActive(target as SettingsSection)
  }, [target, setActive])

  // A new section starts at its top.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [active])

  const render = RENDER[active] ?? RENDER[SettingsSection.General]
  return (
    <div ref={scroller} className="absolute inset-0 overflow-y-auto">
      <SaveScopeSwitch />
      <div className="mx-auto max-w-3xl px-6 py-8 pb-24">
        {loaded ? (
          <Fragment key={active}>{render()}</Fragment>
        ) : (
          <>
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="mt-6 h-48 w-full rounded-xl" />
          </>
        )}
      </div>
    </div>
  )
}

/** Top bar: whether edits change the team's settings (committed) or only yours. */
function SaveScopeSwitch() {
  const scope = useSaveScope((s) => s.scope)
  const set = useSaveScope((s) => s.set)
  return (
    <PageActions>
      <span className="hidden text-xs text-muted-foreground lg:inline">Save changes for</span>
      <Segmented<SaveScope>
        size="sm"
        aria-label="Save changes for"
        value={scope}
        onChange={set}
        options={[
          { value: "team", label: <><UsersIcon className="size-3.5" /> Team</>},
          { value: "personal", label: <><UserIcon className="size-3.5" /> Just me</>},
        ]}
      />
    </PageActions>
  )
}
