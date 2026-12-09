"use client"

import { TimePicker } from "@/components/kit/date-picker"
import { useEffect, useState } from "react"
import { BugIcon, Loader2Icon, MailIcon, MessageSquareIcon, PlugIcon, UsersIcon } from "lucide-react"
import { toast } from "sonner"
import type { IntegrationStatus, TrackerId } from "@shared"
import { integrationsApi } from "@/lib/api/endpoints"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ToneBadge } from "@/components/kit/badge"
import { GithubConnectionSettings } from "@/features/github/components/github-connection-settings"
import { SentryConnectionSettings } from "@/features/sentry/components/sentry-connection-settings"
import { McpServersSection } from "@/features/connections/components/connections-page"
import { TrackerConnectionSettings } from "@/features/issues/components/tracker-connection-settings"
import { TeamsSettings } from "@/features/teams/components/teams-settings"
import { SettingsSection } from "../lib/constants"
import { Switch } from "@/components/ui/switch"
import { Checkbox } from "@/components/ui/checkbox"
import { useSettingsSection } from "../hooks/use-settings-section"
import { SaveIndicator } from "./save-indicator"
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
        <SettingsRows title="Tools and messages">
          <SettingsRow
            icon={<PlugIcon className="size-4" />}
            label="MCP servers"
            hint="External tools your bots can use"
            value="Manage"
            sheet={{ title: "MCP servers", description: "Bots only get the servers listed here, never everything set up in Claude Code.", content: <McpServersSection embedded /> }}
          />
          <SettingsRow
            icon={<UsersIcon className="size-4" />}
            label="Microsoft Teams"
            hint="Approve and get updates from Teams"
            value="Set up"
            sheet={{ title: "Microsoft Teams", content: <TeamsSettings /> }}
          />
          <SettingsRow
            icon={<MessageSquareIcon className="size-4" />}
            label="Digests"
            hint="A short daily summary posted to Slack or Teams"
            value={<DigestStatus />}
            sheet={{
              title: "Digests",
              description: "A short daily summary posted to Slack or Teams. Webhooks are stored only on this machine.",
              content: (
                <div className="space-y-5">
                  <DigestSchedule />
                  <DigestChannels />
                </div>
              ),
            }}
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

function DigestStatus() {
  const { value } = useSettingsSection("digest")
  return <span className="text-xs">{value?.enabled ? `Daily at ${value.time}` : "Off"}</span>
}

type Channel = "slackWebhook" | "teamsWebhook"
const CHANNELS: { key: Channel; status: keyof IntegrationStatus; label: string; placeholder: string }[] = [
  { key: "slackWebhook", status: "slack", label: "Slack incoming webhook", placeholder: "https://hooks.slack.com/services/…" },
  { key: "teamsWebhook", status: "teams", label: "Microsoft Teams Workflow webhook", placeholder: "https://…logic.azure.com/… (same URL as Teams step 3)" },
]

/** Webhook URLs (write-only: the server only says whether each is set). */
function DigestChannels() {
  const [status, setStatus] = useState<IntegrationStatus | null>(null)
  const [values, setValues] = useState<Record<Channel, string>>({ slackWebhook: "", teamsWebhook: "" })
  const [busy, setBusy] = useState<Channel | null>(null)

  useEffect(() => {
    integrationsApi.get().then(setStatus).catch(() => setStatus({ slack: false, teams: false, email: false }))
  }, [])

  const save = async (key: Channel, value: string) => {
    setBusy(key)
    try {
      setStatus(await integrationsApi.update({ [key]: value }))
      setValues((v) => ({ ...v, [key]: "" }))
      toast.success(value ? "Saved" : "Removed")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      {CHANNELS.map((c) => {
        const set = !!status?.[c.status]
        return (
          <form
            key={c.key}
            className="space-y-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (values[c.key].trim()) void save(c.key, values[c.key].trim())
            }}
          >
            <div className="flex items-center gap-2">
              <Label htmlFor={`digest-${c.key}`}>{c.label}</Label>
              {set && (
                <ToneBadge tone="success" size="sm" dot>
                  Connected
                </ToneBadge>
              )}
            </div>
            <div className="flex gap-2">
              <Input
                id={`digest-${c.key}`}
                type="password"
                autoComplete="off"
                value={values[c.key]}
                onChange={(e) => setValues((v) => ({ ...v, [c.key]: e.target.value }))}
                placeholder={set ? "Paste a new URL to replace it" : c.placeholder}
                className="font-mono text-xs"
              />
              <Button type="submit" size="sm" variant="outline" disabled={!values[c.key].trim() || busy === c.key}>
                {busy === c.key && <Loader2Icon className="animate-spin" data-icon="inline-start" />} Save
              </Button>
              {set && (
                <Button type="button" size="sm" variant="ghost" className="tone-danger tone-text" onClick={() => void save(c.key, "")} disabled={busy === c.key}>
                  Remove
                </Button>
              )}
            </div>
          </form>
        )
      })}
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <MailIcon className="size-3.5" />
        Email digests use SMTP settings in <code className="font-mono">.cox/runs/secrets.json</code>
        {status?.email ? " (configured)." : "."}
      </p>
    </div>
  )
}

/** When the daily digest goes out, and where (team setting; the webhooks themselves stay local). */
function DigestSchedule() {
  const { value, update, status } = useSettingsSection("digest")
  const channels = value?.channels ?? ["slack"]
  const toggle = (ch: "slack" | "teams") => update({ channels: channels.includes(ch) ? channels.filter((c) => c !== ch) : [...channels, ch] })
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label htmlFor="digest-on">Send a daily digest</Label>
          <p className="text-xs text-muted-foreground">e.g. “3 goals done, 2 PRs ready, 1 needs you, $4.92 spent”, with a link back to Cox.</p>
        </div>
        <div className="flex items-center gap-2">
          <SaveIndicator status={status} />
          <Switch id="digest-on" checked={!!value?.enabled} onCheckedChange={(enabled) => update({ enabled })} />
        </div>
      </div>
      {value?.enabled && (
        <div className="flex flex-wrap items-center gap-3">
          <Label htmlFor="digest-time" className="text-xs text-muted-foreground">Every day at</Label>
          <TimePicker id="digest-time" value={value.time} onChange={(time) => update({ time })} className="w-36" />
          <span className="text-xs text-muted-foreground">to</span>
          {(["slack", "teams"] as const).map((ch) => (
            <label key={ch} className="flex items-center gap-1.5 text-sm">
              <Checkbox checked={channels.includes(ch)} onCheckedChange={() => toggle(ch)} /> {ch === "slack" ? "Slack" : "Teams"}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
