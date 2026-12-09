import { Link2Icon, ClapperboardIcon, CpuIcon, FolderGit2Icon, GaugeIcon, PaletteIcon, SirenIcon } from "lucide-react"
import { PackageIcon, UsersIcon, WaypointsIcon, ServerIcon, WalletIcon, BellRingIcon, DatabaseIcon, PlugIcon, ShieldIcon, SlidersHorizontalIcon, SmartphoneIcon } from "lucide-react"
import { WorkPhase } from "@shared"

export const AUTOSAVE_MS = 500
export const SAVED_VISIBLE_MS = 2000

/** Settings sections, in page order. */
export const SettingsSection = {
  General: "general",
  Appearance: "appearance",
  Providers: "providers",
  Budgets: "budgets",
  Security: "security",
  Context: "context",
  Proof: "proof",
  Quality: "quality",
  Autopilot: "autopilot",
  Packs: "packs",
  Alerts: "alerts",
  Remote: "remote",
  Room: "room",
  Workspace: "workspace",
  Runner: "runner",
  Integrations: "integrations",
  Data: "data",
  /** Business analysis only: the project's tools (GitHub board, wiki, Asana…). */
  Links: "links",
} as const
export type SettingsSection = (typeof SettingsSection)[keyof typeof SettingsSection]

export const SECTIONS: { id: SettingsSection; label: string; icon: typeof SlidersHorizontalIcon; description: string }[] = [
  { id: SettingsSection.General, label: "General", icon: SlidersHorizontalIcon, description: "Which model each workflow phase uses." },
  { id: SettingsSection.Appearance, label: "Appearance", icon: PaletteIcon, description: "Accent colour, wallpaper and text size. Just for you, in this browser." },
  { id: SettingsSection.Providers, label: "Providers", icon: CpuIcon, description: "Run phases on Codex, Gemini or a local model, with fallbacks when one is down." },
  { id: SettingsSection.Budgets, label: "Budgets", icon: WalletIcon, description: "Spend caps per goal and per day. Goals pause at a cap instead of overspending." },
  { id: SettingsSection.Security, label: "Security", icon: ShieldIcon, description: "Security review, what blocks commits and PRs, and which paths count as sensitive." },
  { id: SettingsSection.Context, label: "Context", icon: WaypointsIcon, description: "The repo map bots read instead of exploring, and the cards written about each module." },
  { id: SettingsSection.Proof, label: "Proof", icon: ClapperboardIcon, description: "The Verify step: open the app in a headless browser, record the feature working, attach it to the PR." },
  { id: SettingsSection.Quality, label: "Quality", icon: GaugeIcon, description: "Checks run while verifying. A failing check pauses the goal until you accept it." },
  { id: SettingsSection.Autopilot, label: "Autopilot", icon: SirenIcon, description: "Sentry incidents fixed reproduce-first. When, if ever, autopilot may open a PR on its own." },
  { id: SettingsSection.Packs, label: "Packs", icon: PackageIcon, description: "Ready-made teams for your stack, and the registries Browse skills searches." },
  { id: SettingsSection.Alerts, label: "Alerts", icon: BellRingIcon, description: "How Cox reaches you when you're away. Personal to this machine." },
  { id: SettingsSection.Remote, label: "Remote approvals", icon: SmartphoneIcon, description: "Approve from your phone through a temporary, approvals-only link." },
  { id: SettingsSection.Room, label: "Team room", icon: UsersIcon, description: "Teammates watch, approve and comment from their own browser. Everything runs on this machine." },
  { id: SettingsSection.Workspace, label: "Projects", icon: FolderGit2Icon, description: "Workspaces hold projects; a project is several repos worked on as one: their folders, which one hosts the team, and how QA runs each app." },
  { id: SettingsSection.Runner, label: "Runner", icon: ServerIcon, description: "Where schedules and triggers run. Background mode keeps them running with the tab closed." },
  { id: SettingsSection.Integrations, label: "Integrations", icon: PlugIcon, description: "Services Cox connects to." },
  { id: SettingsSection.Links, label: "Links", icon: Link2Icon, description: "Where this project's work lives: the GitHub board and repos, the wiki, Asana, Jira, Confluence, Figma, Slack… Shared with the team." },
  { id: SettingsSection.Data, label: "Data", icon: DatabaseIcon, description: "What Cox keeps, where, and for how long." },
]

/** Sidebar groups while Settings is open, in page order (the page renders sections in this order). */
export const SECTION_GROUPS: { label: string; ids: SettingsSection[] }[] = [
  { label: "Workspace", ids: [SettingsSection.General, SettingsSection.Workspace, SettingsSection.Room, SettingsSection.Remote, SettingsSection.Runner] },
  { label: "Agents", ids: [SettingsSection.Providers, SettingsSection.Budgets, SettingsSection.Context, SettingsSection.Packs] },
  { label: "Quality and safety", ids: [SettingsSection.Security, SettingsSection.Proof, SettingsSection.Quality, SettingsSection.Autopilot] },
  { label: "Personal", ids: [SettingsSection.Appearance, SettingsSection.Alerts] },
  { label: "Connections", ids: [SettingsSection.Integrations, SettingsSection.Data] },
]

/** Settings a business-analysis project uses: no repo map, proof, quality gates, autopilot or packs. */
export const BA_SECTION_GROUPS: typeof SECTION_GROUPS = [
  { label: "Project", ids: [SettingsSection.Links, SettingsSection.General, SettingsSection.Room] },
  { label: "Agents", ids: [SettingsSection.Providers, SettingsSection.Budgets] },
  { label: "Personal", ids: [SettingsSection.Appearance, SettingsSection.Alerts] },
  { label: "Connections", ids: [SettingsSection.Integrations, SettingsSection.Data] },
]

/** Phases a model can be chosen for, in workflow order (chat uses each bot's own setting). */
export const PHASES: { id: Exclude<WorkPhase, typeof WorkPhase.Chat>; label: string; hint: string }[] = [
  { id: WorkPhase.Discovery, label: "Discovery", hint: "Business Analyst writes the requirements" },
  { id: WorkPhase.Planning, label: "Planning", hint: "Planner investigates and drafts tasks" },
  { id: WorkPhase.Build, label: "Build", hint: "Developer implements each task" },
  { id: WorkPhase.Security, label: "Security review", hint: "Security Auditor reviews risky changes" },
  { id: WorkPhase.Testing, label: "Testing", hint: "QA verifies the work" },
  { id: WorkPhase.Acceptance, label: "Acceptance", hint: "Business Analyst checks the result like the client" },
  { id: WorkPhase.Reporting, label: "Reporting", hint: "Team Lead writes the final report" },
]

/** Files Cox writes, and whether they're shared through git. */
export const DATA_FILES: { path: string; committed: boolean; what: string }[] = [
  { path: ".cox/settings.json, config.json", committed: true, what: "Team settings: models per phase, budgets, security policy" },
  { path: ".cox/bots/, skills/, goal-templates/", committed: true, what: "Your team, its skills, memory and goal templates" },
  { path: ".cox/mcp.json, sentry.json, github/", committed: true, what: "Team integrations (tokens are references, never values)" },
  { path: ".cox/schedules.json, triggers.json", committed: true, what: "Team automation; each item runs only on its owner's machine" },
  { path: ".cox/context/", committed: true, what: "Repo map (INDEX.md) and module cards, with your notes and decisions; in a workspace, the links between repos people confirmed or added" },
  { path: ".cox/requirements/", committed: true, what: "Business-analyst requirements packs (cox ba)" },
  { path: ".cox/runs/board.json", committed: false, what: "Your goals and tasks" },
  { path: ".cox/runs/settings.local.json, config.local.json", committed: false, what: "Your personal overrides (port, permission mode, models…)" },
  { path: ".cox/runs/schedules.json, triggers.json", committed: false, what: "Your personal automation" },
  { path: ".cox/runs/audit.jsonl, ledger.jsonl", committed: false, what: "Audit log and one row per bot run" },
  { path: ".cox/runs/experiments.json, outcomes.json, evals.json", committed: false, what: "Your experiments, goal outcomes and replay evals" },
  { path: ".cox/runs/secrets.json", committed: false, what: "Tokens and webhooks; never sent back to the UI" },
  { path: ".cox/runs/proof/", committed: false, what: "Proof recordings, screenshots and quality reports (pushed to cox/proof only when a PR opens)" },
]

export const RETENTION_LIMITS = { min: 1, max: 3650 } as const
