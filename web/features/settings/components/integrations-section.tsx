"use client"

import { useEffect } from "react"
import { BugIcon, PlugIcon } from "lucide-react"
import type { TrackerId } from "@shared"
import { ToneBadge } from "@/components/kit/badge"
import { GithubConnectionSettings } from "@/features/github/components/github-connection-settings"
import { SentryConnectionSettings } from "@/features/sentry/components/sentry-connection-settings"
import { McpServersSection } from "@/features/connections/components/connections-page"
import { TrackerConnectionSettings } from "@/features/issues/components/tracker-connection-settings"
import { SettingsSection } from "../lib/constants"
import { SettingsCard } from "./settings-card"
import { SettingsRow, SettingsRows } from "./settings-rows"
import type { Tone } from "@/components/kit/tone"
import { GithubMark } from "@/components/kit/brand-icons"
import { loadProject } from "@/features/github/lib/actions"
import { SetupState, useGithubStore } from "@/features/github/lib/github-store"
import { loadStatus as loadSentryStatus } from "@/features/sentry/lib/actions"
import { SentrySetup, useSentryStore } from "@/features/sentry/lib/sentry-store"
import { TRACKER_META } from "@/features/issues/lib/meta"
import { loadTrackerStatus, useTrackerStore } from "@/features/issues/lib/tracker-store"

/**
 * The one place to connect services. Each service is a row with its status; its connect form opens
 * in a sheet, so the page stays one screen.
 */
export function IntegrationsSection() {
  return (
    <SettingsCard bare id={SettingsSection.Integrations}>
      <div className="space-y-5">
        <SettingsRows title="Sources">
          <SettingsRow
            icon={<GithubMark className="size-4" />}
            label="GitHub"
            hint="The project board and pull requests"
            value={<GithubStatus />}
            sheet={{ title: "GitHub", description: "Which project board the GitHub page shows.", content: <GithubConnectionSettings /> }}
          />
          <SettingsRow
            icon={<BugIcon className="size-4" />}
            label="Sentry"
            hint="Production errors to hand to a bot"
            value={<SentryStatusBadge />}
            sheet={{ title: "Sentry", description: "Which org and projects the Sentry page shows.", content: <SentryConnectionSettings /> }}
          />
          {(["linear", "jira"] as const).map((t) => (
            <SettingsRow
              key={t}
              icon={<TrackerIcon tracker={t} />}
              label={TRACKER_META[t].label}
              hint="Issues to hand off; status can sync back"
              value={<TrackerStatus tracker={t} />}
              sheet={{ title: TRACKER_META[t].label, content: <TrackerConnectionSettings tracker={t} /> }}
            />
          ))}
        </SettingsRows>
        <SettingsRows title="Tools">
          <SettingsRow
            icon={<PlugIcon className="size-4" />}
            label="MCP servers"
            hint="External tools your bots can use"
            value="Manage"
            sheet={{ title: "MCP servers", description: "Bots only get the servers listed here, never everything set up in Claude Code.", content: <McpServersSection embedded /> }}
          />
        </SettingsRows>
      </div>
    </SettingsCard>
  )
}

function Status({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <ToneBadge tone={tone} size="sm" dot>
      {children}
    </ToneBadge>
  )
}

/** Row status reads the same stores the forms use, and loads them when nothing has yet. */
function GithubStatus() {
  const setup = useGithubStore((s) => s.setup)
  const project = useGithubStore((s) => s.project)
  useEffect(() => {
    if (useGithubStore.getState().setup === SetupState.Loading) void loadProject()
  }, [])
  if (setup === SetupState.Loading) return <span className="text-xs">Checking…</span>
  return setup === SetupState.Connected && project ? (
    <span className="flex min-w-0 items-center gap-2">
      <span className="hidden max-w-40 truncate text-xs sm:inline">{project.title}</span>
      <Status tone="success">Connected</Status>
    </span>
  ) : (
    <Status tone="neutral">Not connected</Status>
  )
}

function SentryStatusBadge() {
  const setup = useSentryStore((s) => s.setup)
  useEffect(() => {
    void loadSentryStatus()
  }, [])
  switch (setup) {
    case SentrySetup.Loading:
      return <span className="text-xs">Checking…</span>
    case SentrySetup.Connected:
      return <Status tone="success">Connected</Status>
    case SentrySetup.NeedsToken:
      return <Status tone="warning">Needs a token</Status>
    case SentrySetup.Error:
      return <Status tone="danger">Can&apos;t connect</Status>
    default:
      return <Status tone="neutral">Not connected</Status>
  }
}

function TrackerStatus({ tracker }: { tracker: TrackerId }) {
  const status = useTrackerStore((s) => s[tracker].status)
  useEffect(() => {
    void loadTrackerStatus(tracker)
  }, [tracker])
  return status?.config ? <Status tone="success">Connected</Status> : <Status tone="neutral">Not connected</Status>
}

function TrackerIcon({ tracker }: { tracker: TrackerId }) {
  const Icon = TRACKER_META[tracker].icon
  return <Icon className="size-4" />
}
