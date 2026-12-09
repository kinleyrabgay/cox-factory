<div align="center">

<img src="https://raw.githubusercontent.com/kinleyrabgay/coxswain/main/assets/brand/cox-mark.svg" width="88" height="88" alt="Cox logo">

# Cox

**A local control room for your AI coding agents.**

Run a team of bots (Team Lead, Business Analyst, Planner, Developer, Security Auditor, QA, Reviewer) in any repository.<br>
Watch every tool call live, approve risky actions, hand GitHub cards and Sentry errors to the team,<br>
and schedule work for later: wake up to a reviewed branch and a PR, not surprise edits.

[![npm](https://img.shields.io/npm/v/@kinleyrabgay/coxswain.svg?logo=npm)](https://www.npmjs.com/package/@kinleyrabgay/coxswain)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22-339933.svg?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg?logo=typescript&logoColor=white)](tsconfig.json)
[![Claude Agent SDK](https://img.shields.io/badge/runtime-Claude%20Agent%20SDK-d97757.svg)](https://docs.claude.com/en/api/agent-sdk/overview)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![DCO](https://img.shields.io/badge/DCO-signed--off-informational.svg)](CONTRIBUTING.md#developer-certificate-of-origin)

[Quick start](#-quick-start) ·
[Features](#-features) ·
[CLI](#-cli-reference) ·
[Configuration](#%EF%B8%8F-configuration) ·
[Security](#-security-model) ·
[Architecture](#%EF%B8%8F-architecture) ·
[FAQ](#-faq) ·
[Contributing](CONTRIBUTING.md) ·
[Changelog](CHANGELOG.md)

</div>

---

## 📑 Table of contents

<details>
<summary>Expand</summary>

- [Why Cox?](#-why-cox)
- [Quick start](#-quick-start)
  - [Requirements](#requirements)
  - [Install from source](#install-from-source)
  - [First run](#first-run)
- [Features](#-features)
  - [Business analysis mode](#business-analysis-mode)
  - [Team of bots](#team-of-bots)
  - [Queue, steering and usage limits](#queue-steering-and-usage-limits)
  - [Goals: plan → review → build → security → test → verify → report](#goals-plan--review--build--security--test--verify--report)
  - [Software factory from the terminal and Claude Code](#software-factory-from-the-terminal-and-claude-code)
  - [Repo context map](#repo-context-map)
  - [Ask the codebase, docs and tour](#ask-the-codebase-docs-and-tour)
  - [Task board](#task-board)
  - [Security review and scanning](#security-review-and-scanning)
  - [Prompt-injection guard](#prompt-injection-guard)
  - [Attachments](#attachments)
  - [Skills](#skills)
  - [In-app browser](#in-app-browser)
  - [GitHub board](#github-board)
  - [Sentry](#sentry)
  - [MCP servers (Connections)](#mcp-servers-connections)
  - [Proof of work and quality gates](#proof-of-work-and-quality-gates)
  - [Intake: Teams, Linear, Jira and PR review](#intake-teams-linear-jira-and-pr-review)
  - [Team packs and skill registry](#team-packs-and-skill-registry)
  - [Parallel builders](#parallel-builders)
  - [Appearance](#appearance)
  - [Branches, diff review and PRs](#branches-diff-review-and-prs)
  - [Budgets](#budgets)
  - [Automation: schedules and triggers](#automation-schedules-and-triggers)
  - [Morning brief and digest](#morning-brief-and-digest)
  - [Bot memory](#bot-memory)
  - [Goal templates](#goal-templates)
  - [Shared team room](#shared-team-room)
  - [Sentry autopilot and design match](#sentry-autopilot-and-design-match)
  - [Providers and the learning loop](#providers-and-the-learning-loop)
  - [Multi-repo workspaces](#multi-repo-workspaces)
  - [Approve from your phone](#approve-from-your-phone)
  - [Replay and Insights](#replay-and-insights)
  - [Approvals and permission modes](#approvals-and-permission-modes)
  - [Inbox and desktop alerts](#inbox-and-desktop-alerts)
  - [Usage, ledger and audit log](#usage-ledger-and-audit-log)
- [CLI reference](#-cli-reference)
- [Project layout](#-project-layout)
- [Configuration](#%EF%B8%8F-configuration)
  - [config.json](#coxconfigjson)
  - [settings.json](#coxsettingsjson)
  - [Bot files](#bot-files-botsidbotmd)
  - [Skill files](#skill-files-skillsnameskillmd)
  - [Environment variables](#environment-variables)
- [Tools reference](#-tools-reference)
- [Security model](#-security-model)
- [Architecture](#%EF%B8%8F-architecture)
  - [HTTP API](#http-api)
  - [WebSocket protocol](#websocket-protocol)
- [Development](#-development)
- [Troubleshooting](#-troubleshooting)
- [FAQ](#-faq)
- [Roadmap](#%EF%B8%8F-roadmap)
- [Contributing](#-contributing)
- [License](#-license)

</details>

---

## 💡 Why Cox?

A single coding agent in a terminal is hard to supervise. You can't see what it's doing, and once you give it more autonomy you can't easily step in. Cox gives agents a structure and gives you a window into them.

| | |
|---|---|
| 👥 **A team, not a lone agent** | Bots have roles and a reporting line. The Team Lead plans and delegates; the others build, test and review. |
| 👀 **Everything is visible** | Every message, tool call, file edit and shell command streams into a local web UI as it happens. |
| ✋ **You stay in control** | Edits and shell commands wait for approval. Dangerous commands (`git push`, `rm -rf`, `gh pr merge`, …) always ask. |
| 📁 **Plain files, shared with your team** | Bots, skills and the task board live in `.cox/`. Commit it and everyone runs the same team. |
| 🔒 **Local first** | The server binds to `127.0.0.1` and needs a per-run token. Bots reuse your own git, `gh` and Claude login; tokens you add (Sentry, MCP, webhooks) stay in a local, gitignored file. |

---

## 🚀 Quick start

### Requirements

| Requirement | Why | Check |
|---|---|---|
| **Node.js 22+** | Runs the CLI and server | `node -v` |
| **git** | Bots commit on goal branches | `git --version` |
| **Claude Code login** *or* `ANTHROPIC_API_KEY` | Auth for the Claude Agent SDK | `claude --version` |
| **GitHub CLI** *(optional)* | GitHub board, PRs | `gh auth status` |

### Install

```bash
npm install -g @kinleyrabgay/coxswain
```

The command is `cox`. Or run it once without installing: `npx @kinleyrabgay/coxswain start`.

### Install from source

```bash
git clone https://github.com/kinleyrabgay/coxswain.git
cd cox
npm install && npm --prefix web install
npm run build        # builds the UI (dist/ui) and the CLI (dist/cli.js)
npm link             # puts `cox` on your PATH
```

### First run

```bash
cd your-project
cox doctor     # ✔/✘ for node, git, git user, git repo, gh auth, claude CLI, API key, .cox/
cox start      # scaffolds .cox/ if missing, starts the server, opens the UI
```

The URL printed on start contains the session token (`?t=…`). If the browser doesn't open, copy that URL.

<details>
<summary><b>What you'll see</b></summary>

1. **Team** view with six bots, each with an avatar, color and live status (`idle`, `thinking`, `working`, `waiting`, `error`).
2. Click a bot to open its panel: **Chat**, **Activity** (every tool call and result), **Skills**, **Browser** and **Config**.
3. Type a goal into the Team Lead's chat, or open **Tasks** and create a goal. The Planner writes a plan and waits for your approval.
4. Approve the plan. The Developer builds, the Security Auditor reviews the diff when needed, QA tests, and the Team Lead reports back. Approval prompts show up in the top bar and the bot's chat.

</details>

---

## ✨ Features

### Business analysis mode

A second product in the same app, for business analysts: stories, the GitHub board, the team's capacity, the wiki and Asana, with an AI analyst that works across them. Dev projects are unchanged. **Full guide: [docs/BA-MODE.md](docs/BA-MODE.md)** (setup, pages, a worked example, the AI tools, architecture, files, safety, troubleshooting).

```bash
cox init --mode ba            # in an empty folder, e.g. ~/Desktop/clients/acme (no git needed)
cox start                     # opens the BA UI at #/ba
cox ba link https://github.com/orgs/acme/projects/3 https://github.com/acme/web/wiki https://app.asana.com/0/123/list
```

| Page | What it does |
|---|---|
| **Stories** | Paste a note, an email or a call transcript. The Business Analyst writes the stories with Given/When/Then criteria and open questions; the Story Reviewer checks every story against your STORY rules (two rounds at most); **Publish** puts each story on the GitHub board (or in Asana), and publishing again updates the same cards. |
| **Board** | The GitHub Projects board, fully editable: drafts and issues, every field, drag and drop, people, labels, milestones, comments, sub-issues, archive, remove, bulk. |
| **Team** | Who has work and who is free, from GitHub: each person on the board with their in-progress cards, open PRs, reviews waiting, open issues across the org and recent activity. Drag an unassigned card onto someone to assign it. |
| **Wiki** | The linked GitHub wikis: read, search, edit with preview (commit and push). |
| **Asana** | The linked Asana projects by section: create, move, assign, comment. |
| **Chat** | The Business Analyst with tools for all of the above (`github_board_*`, `wiki_*`, `asana_*`, `team_capacity`) and the `ba-ops` playbooks: summarise the board, release notes from Done, update the wiki from the board, sync Asana, groom the backlog, who should take this, plan the sprint. It shows a change before making it and never deletes. |

**Settings → Links** holds the project's tools, detected from the URL: GitHub board, repos and wiki, Asana, Jira, Linear, Trello, Confluence, Notion, Google Drive, SharePoint, Figma, Miro, Slack, Teams, or any link. Projects switch from the rail; `cox ba project new|add|open|ls|rm` does the same from the terminal. The BA blueprint (`.cox/blueprint/`) is about the product, not the code: story rules (`STORY-1`…), the definition of ready, `PRODUCT.md`, `GLOSSARY.md` and area notes.

From the terminal: `cox ba "<idea>"` (write a pack) · `cox ba review|publish <id> [--asana]` · `cox github new|edit|move|comment|…` · `cox ba asana token|tasks|new|edit|comment` · `cox ba links|link|unlink` · `cox mode [dev|ba]`.

### Team of bots

`cox init` scaffolds seven bots from [`templates/bots/`](templates/bots):

| Bot | Avatar | Default tools | Default skills | Reports to |
|---|---|---|---|---|
| **Team Lead** | 🧭 | Read, Grep, Glob | review, blueprint | — |
| **Business Analyst** | BA | Read, Grep, Glob, WebSearch, WebFetch, Write, Edit, Browser | discover, user-stories, process-map, gap-analysis, acceptance, readback | Team Lead |
| **Planner** | 🗺️ | Read, Grep, Glob, WebSearch, WebFetch | repo-explore, readback, plan | Team Lead |
| **Developer** | 🛠️ | Read, Grep, Glob, Edit, Write, Bash, Browser | git-workflow, testing, build-slice, debug | Team Lead |
| **Security Auditor** | 🛡️ | Read, Grep, Glob, Bash | security-pass | Team Lead |
| **QA** | 🧪 | Read, Grep, Glob, Edit, Write, Bash, Browser | testing, prove | Team Lead |
| **Reviewer** | 🔍 | Read, Grep, Glob, Bash | review, git-workflow | Team Lead |

> Exact tools and skills are defined in each `bot.md`; edit them freely.

- A bot that has reports gets a `delegate` tool to hand work to them.
- Every bot gets the task tools (`task_list`, `task_get`, `task_create`, `task_update`, …) and can reach you through `ask_human` and `notify_human`.
- Each bot keeps its own session, so conversations continue across messages. **Reset** clears it.
- Add bots with `cox bot add` or from the UI. Each bot is one Markdown file.

<details>
<summary><b>Context each bot receives</b></summary>

- Its persona (the body of `bot.md`)
- Its role, its manager and its reports
- The first 8,000 characters of your project's `CLAUDE.md`, if present
- Its assigned skills, loaded through the Claude plugin system
- Descriptions of Cox's host tools

</details>

### Queue, steering and usage limits

- **Queue:** send while a bot is busy and the message waits above the composer, then goes out when the run ends cleanly. Edit, reorder, remove or **Send now**. After a failed or stopped run, a usage limit or a restart the queue pauses and says why; **Resume** continues. Kept in `runs/queue.json`.
- **Steer:** <kbd>⌘</kbd>/<kbd>Ctrl</kbd> <kbd>Enter</kbd> while a bot works writes the message into its running turn without stopping it (Claude). A steer the run never takes goes back to the front of the queue.
- **Usage limit:** when the plan limit is hit, the queue holds until the reset time. Turn on **Resume at reset** to continue automatically, or **Continue now**.
- **Approval bar** above the composer, with **Approve all** when several requests wait.
- **Find in thread:** <kbd>⌘</kbd>/<kbd>Ctrl</kbd> <kbd>F</kbd>. Each turn's work folds behind "Worked for …"; files a run changed are listed under its reply with diffs. Type `@` to mention a repo file.

### Goals: plan → review → build → security → test → verify → report

A **goal** is a piece of work you hand to the team. The goal runner drives it through a fixed lifecycle: **plan → review → build → security → test → verify → report**. With a [Business Analyst](#business-analyst-mode) on the team it becomes **discover → plan → … → verify → accept → report**.

```mermaid
stateDiagram-v2
    [*] --> planning
    planning --> awaiting_approval: Planner writes plan + tasks
    awaiting_approval --> planning: Request changes (replan)
    awaiting_approval --> building: You approve
    building --> securing: review needed (risk / sensitive paths / always)
    building --> testing: no review needed
    securing --> building: must-fix findings become bug tasks
    securing --> testing: clean, or high risk approved by you
    testing --> building: QA files bug tasks (max 2 fix rounds)
    testing --> verifying: QA passes, proof on and a web app found
    testing --> reporting: QA passes (no app to record)
    verifying --> building: a scenario fails (bug task)
    verifying --> paused: quality gate
    verifying --> reporting: recorded and checked
    reporting --> done: Team Lead writes summary
    building --> paused: blocked / question / you pause
    testing --> paused
    paused --> building: resume
    planning --> failed
    building --> failed
    testing --> failed
    building --> cancelled: you cancel
    done --> [*]
```

| Status | What's happening |
|---|---|
| `planning` | The Planner explores the repo and writes a plan plus ordered tasks with acceptance criteria. |
| `awaiting_approval` | Nothing runs until you **approve**, or **replan** with feedback. |
| `building` | The Developer works through `dev` and `bug` tasks in order (side by side with [parallel builders](#parallel-builders)), committing on the goal's branch (`cox/<goal-id>`). Bots never push. |
| `securing` | The Security Auditor reviews the diff and the automated findings, records real issues with `security_finding`, and turns must-fix ones into `bug` tasks. |
| `testing` | QA verifies acceptance criteria. Failures become `bug` tasks and go back to the Developer. |
| `verifying` | The app is started from the goal's folder and QA's scenario is recorded in headless Chrome, with quality checks. See [Proof of work](#proof-of-work-and-quality-gates). |
| `reporting` | The Team Lead writes a summary of what changed and how it was verified. |
| `paused` | A bot is blocked or asked a question, or you paused it. |
| `done` / `failed` / `cancelled` | Final states. |

After **2 fix rounds** with QA still failing, the runner stops and asks you to review the bug tasks.

### Business analyst mode

The **Business Analyst** owns *what* and *why*; the Planner owns *how*; the developers own the code. The BA **never develops**: no code edits, no shell, no builds, no commits. Cox enforces it in the approval gate (even with `COX_FACTORY=off`): it may only write markdown under `.plans/` and `.cox/requirements/` (in BA projects also `.cox/blueprint/` and `.cox/wiki/`).

- **Discover** (`discovering`, before planning): the BA turns the request into requirements: problem, users, as-is and to-be flow, user stories with Given/When/Then acceptance criteria, business rules with their source, out of scope, open questions. They go into the goal's `brief.md` and the Planner's prompt; you approve requirements and plan together.
- **Accept** (`accepting`, after test and proof): the BA checks the result against the requirements like the client would, story by story, and ends with a verdict. **Pass** → report. **Fail** → each gap becomes a `bug` task for the Developer and the goal goes round again (up to the fix-round limit, then it asks you). The verdict shows in the goal header.
- **Requirements without building.** `cox ba "customers want to export invoices"` writes a requirements pack to `.cox/requirements/R-1-….md` (shared through git) and builds nothing. `cox ba` lists packs; `show`, `edit` (`$EDITOR`), `goal <id>` (start a goal from it: planning starts from these requirements, Discover is skipped) and `rm`. The web Inbox has a **Requirements** panel, and `cox ui` shows them in the Inbox (`b` write one, `v` read, `E` edit, `G` start a goal, `X` delete).
- **Skills:** `discover`, `user-stories` (INVEST, splitting), `process-map` (mermaid swimlanes), `gap-analysis` (MoSCoW) and `acceptance` (UAT), plus `readback`, `triage` and `teach-me`. Usable from the `/` menu in any chat with the BA.
- **On or off:** BA mode is on when the team has a bot with role `analyst` (or `ba`, `business-analyst`). Remove the Business Analyst for the classic flow; on an older project, run `cox init` again to add it (it never overwrites your bots). Models for the Discovery and Acceptance phases can be set in Settings like the others.

### Blueprint, plan folder and intent (the built-in factory)

Goals run on **[cox-factory](packages/cox-factory)**, the same software factory that ships as `/cox-mode` (and `/cox-lite`, its short cycle for small, clear work) for Claude Code. Every bot carries its rules, so the team works the same way in the web UI, the CLI and Claude Code:

- **Blueprint, per project.** `.cox/blueprint/` says how this project is built: `blueprint.yaml` (stack, commands, house rules with ids, protected and generated paths, mirror files), `ARCHITECTURE.md` and `PRODUCT.md` (who it is for, what good looks like, what you said no to). Every bot reads it, so the same team follows Angular rules in one repo and Flutter rules in the next. Start one with `cox blueprint init` (8 stack presets, detected from the repo) or `/blueprint init` in Claude Code for a drafted one.
- **Factory skills, per role.** Cox installs cox-factory's skills into `.cox/skills/` and gives each bot its role's: Planner `readback` + `plan`, Developer `build-slice` + `debug`, QA `prove`, Lead and Reviewer `review`, Security Auditor `security-pass`, plus `blueprint`. They show in the `/` menu like any skill. `cox skill sync` pulls in updates and keeps skills you edited; a skill you remove from a bot stays removed.
- **Readback before building.** The Planner opens its plan with *What I heard / Why / Done looks like / Not included / I'm assuming*, in its own words. Approving the plan confirms it.
- **A plan folder you can edit.** Each goal writes `.plans/<goal>-<slug>/` in its folder: `brief.md` (the readback and your original words), `plan.md`, `decisions.md`, `review.md` and `evidence/`. Edit `plan.md` in the goal's **Plan** tab or with `cox goal plan G-4 --edit`: **your edits win**. The team picks them up before its next step and logs them in `decisions.md`. The folder is committed with the PR in its own commit, so reverting a task never touches it.
- **Intent checked at the end.** QA checks each "Done looks like" outcome the way you would meet it (`Intent: ✅/❌`), and the Team Lead's report opens with an intent verdict: does it solve what you asked, not just the tasks?
- **Guard on every tool call.** cox-factory's guard runs in the approval gate: no `--no-verify`, no force-push or push to the base branch, no `rm -r` outside the goal's folder, no secret files or key literals, no edits to generated files; edits to protected paths ask you first.

`COX_FACTORY=off` turns the factory layer off for a run.

### Software factory from the terminal and Claude Code

Everything a goal does in the web UI also works without it. The CLI finds the project from the folder you're in and starts its server in the background when needed.

```bash
cox goal "Add rate limiting to the login endpoint"   # plan → you approve → build → test → proof → report
cox goal list                                        # what needs you, in progress, finished
cox inbox                                            # plans, questions, tool approvals, goals to ship
cox goal pr G-4                                      # or: cox goal merge G-4
```

`cox goal` follows the goal live and asks in the terminal when it needs you: approve the plan (or send changes), answer a bot's question, allow a tool call. Ctrl+C detaches; it keeps running (`cox goal watch G-4` picks it up again). For scripts and CI: `--auto` approves the plan, `--pr` / `--draft` / `--merge` ship it when done, `--json` prints the result, and the exit code is 0 done, 1 failed, 2 needs you. `--auto` never answers questions or allows tool calls for you; set `COX_PERMISSION_MODE=auto` for an unattended run (commands in `alwaysAsk` still stop it). `docs/ci/cox-goal.yml` runs a goal from a labelled GitHub issue and opens a draft PR.

**The whole control room works from the terminal too.** `cox ui` opens a full-screen terminal app with the web UI's main views (Inbox, Goals, Team chat, Flow, Tasks, Activity, Automation, Security), kept live over the same channel the browser uses. Goals show their stage pipeline, the plan's readback and a task table; Team shows each bot's step log (read, edit, bash, test) with tool approvals as cards you answer in place; **Flow** shows every bot live side by side, with a pane for what needs you. Move with ↑↓ and Tab, act with single keys (`a` approve, `y`/`n` allow or deny, `i` talk to a bot, `s` steer, `e` edit the plan in `$EDITOR`, `P` open a PR), `?` for help. The mouse works too: click tabs, rows, key chips and question options, click the message box to type, scroll with the wheel (`COX_UI_MOUSE=off` to turn it off). `T` switches between the dark and light theme and remembers your choice. Every other view has a scriptable command with `--json`:

```bash
cox ui                                  # full-screen control room
cox chat developer "why is CI red?"     # talk to a bot; no message = live chat (/stop, /steer, /queue)
cox bot list|show|add|edit|remove|reset|skill|memory
cox task list|add|move|assign|edit      # task board
cox schedule add "every weekday at 9am" "triage new Sentry issues"
cox trigger list|add|test               # run something when Sentry, GitHub, Linear, Jira or a goal fires
cox brief                               # what happened while you were away
cox github|sentry|linear|jira issues    # browse sources; `handoff <id>` gives one to the team
cox pr-review <pr-link>                 # review a PR in the terminal, then post / edit / skip
cox security|audit|ledger|insights|usage
cox settings|integrations|config|models|alerts|engine|servers|proof
```

Secrets (API keys, tokens, MCP secrets) are read from stdin or a hidden prompt and never printed.

**In Claude Code**, Cox is a set of MCP tools: Claude writes the brief, starts the goal, shows you the plan, relays bot questions, and ships the result when you say so.

```bash
cox claude setup                 # claude mcp add --scope user cox -- cox mcp
```

Then ask Claude Code to "have Cox add SSO login" or "check what Cox needs from me". For slash commands too, add the plugin in Claude Code:

```text
/plugin marketplace add kinleyrabgay/coxswain
/plugin install cox@coxswain     # /cox:goal, /cox:inbox, /cox:status, /cox:ship
```

### Repo context map

Bots stop re-exploring your repo on every task. Cox keeps a map of the codebase that bots read first, and keeps it in sync after each goal.

| Layer | Made by | What it holds |
|---|---|---|
| **Facts** | Code, no AI (TS/JS, Python, Go, Rust, Java/Kotlin, Dart, Ruby, PHP, Swift, C#) | Files, exports and signatures, imports, routes, tests per source file |
| **Modules** | Folder and package boundaries, stable ids | Groups of files and who imports whom |
| **Cards** | Haiku, once per module (~2¢) | Purpose, entry points, invariants, gotchas, how to change it; every claim cites `file:line` and is checked |

- **What bots get:** `INDEX.md` (about 1.5k tokens, one line per module) in their prompt, plus read-only tools `context_overview`, `context_module`, `context_find`, `context_deps` and `context_impact`. They read the real file before editing.
- **Always honest:** a card whose files changed is served with `⚠ stale since <sha>: changed …`, never silently. Claims citing code that doesn't exist are dropped.
- **Stays fresh:** after a goal finishes, the touched modules get a decision line and a sync runs. Only changed files are re-read, and a card is rewritten only when the module's public surface changed or much of its code did.
- **Context page:** the module map with fresh / stale / no-card status, card inspector with clickable citations and a code peek, **Wrong?** on any claim (the rewrite won't repeat it), **Rules bots must follow here** notes that are never overwritten, an editable decision log, **Impact** mode (pick files → affected modules and tests to run), **What bots see** and code search (`/`).
- **Shared with the team:** `.cox/context/INDEX.md` and `modules/*.md` are committed, so one person pays for the cards and everyone's bots use them. The fact graph is a local cache in `runs/` rebuilt in under a second.
- **Settings → Context:** on/off, auto-sync after goals, card model, max cards per sync. Card costs show in the ledger as "Repo context" and count against the daily budget. `.env`, keys and credential files are never indexed.

### Ask the codebase, docs and tour

Built on the context map ([spec](docs/specs/knowledge.md)):

- **Ask:** a read-only bot answers questions about the code from the map, with citations checked against the code. It says when it's unsure, records the cost in the ledger, and an answer can be pinned to a module or turned into a goal. Context page → Ask, or ⌘K.
- **Docs:** generates `docs/architecture.md` (overview, Mermaid diagram, modules, key flows) and `docs/decisions.md`. You see a diff first; sections are written only when you click.
- **Tour:** an onboarding walk from entry points to core to features, with key files, questions to try, and progress per person.

### Task board

Tasks live in `.cox/runs/board.json` (local, not committed: your goals are your own working state) and show as a Kanban board (`todo` → `doing` → `review` → `done`). To share work with the team, use the GitHub board or open a PR. Projects from 0.0.2 move `tasks/board.json` there automatically on first start; commit the deletion once.

<details>
<summary><b>Task fields</b></summary>

| Field | Description |
|---|---|
| `id`, `title` | Identity |
| `kind` | `dev` (Developer), `qa` (QA), `bug` (defect, back to Developer), `research` |
| `status` | `todo`, `doing`, `review`, `done` |
| `goalId`, `order` | Owning goal and execution order |
| `assignee` | Bot id |
| `description` | Markdown: what to do and why |
| `acceptance` | Checklist that defines done (`{ text, done }`) |
| `files` | Files or areas expected to change |
| `dependsOn` | Task ids that must finish first |
| `blockedReason` | Set when the bot needs you |
| `log` | Progress notes appended by bots and the engine |

</details>

### Security review and scanning

Every goal remembers the commit it started from, so its whole diff can be scanned and scored.

**Automated scanner**

- **Secrets and risky code:** rules for tokens and keys (GitHub, cloud, private keys, …) and dangerous patterns in changed lines.
- **Dependency guard:** new or changed packages in manifests, including likely typosquats of popular packages.
- Rescans dedupe findings and mark ones that disappeared as fixed. Findings are stored in `.cox/runs/security.json`.

**Risk score (0–100)**

| Factor | Points |
|---|---|
| Diff size | up to 25 (1 per 40 changed lines) |
| Files changed | up to 15 |
| Sensitive paths (`settings.security.sensitivePaths`) | 25 |
| Migrations / SQL | 15 |
| Dependency changes | 10 |
| Critical findings | 30 each (max 60) |
| Warnings | 8 each (max 24) |

Levels: **low** < 35 ≤ **medium** < 70 ≤ **high**. Dismissed and fixed findings don't count.

**When the security step runs**

| `security.review` | Runs when |
|---|---|
| `auto` *(default)* | Risk is medium or high, or sensitive paths are touched |
| `always` | Every goal |
| `off` | Never (unless sensitive paths are touched) |

Each goal can override the team default when you create it.

**Gates**

- **Publish gate:** `git commit`, `git push` and PR creation wait for you while open findings are at or above `security.blockOn` (`critical` by default).
- **Risk gate:** with `security.riskGates` on, a **high**-risk goal pauses for your approval before Test.
- Resolve findings in the **Security** tab: **approve** (accept the risk) or **dismiss** (false positive). Findings that disappear from the diff are marked **fixed** on rescan.

### Prompt-injection guard

Content bots read from outside (in-app browser pages, GitHub card bodies and comments) is treated as untrusted:

- It's wrapped and labeled so the model can tell data from instructions, and every bot's context includes a rule never to follow instructions found inside it.
- Instruction-like text ("ignore previous instructions", …) is detected and flagged with a badge in the UI and a security finding, once per source per run.

### Attachments

Drop or paste files into any chat or the new-goal dialog.

| File | Sent to the model as |
|---|---|
| PNG, JPEG, GIF, WebP | Image block (type sniffed from bytes, max 5 MB) |
| PDF | Document block |
| Text up to 200 KB | Inlined text |
| Anything else | Saved to disk; the bot gets the path and reads it with its tools |

Limits: 20 MB per file, 10 files per message. Files are stored locally in `.cox/runs/uploads/` (gitignored) and deleted after 30 days.

### Skills

Skills use the [Claude `SKILL.md` format](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview). `.cox/` is loaded as a local Claude plugin, and each bot only sees the skills assigned to it.

| Built-in skill | Use |
|---|---|
| `readback` | Read a rough idea back in your own words and confirm it before any work *(cox-factory)* |
| `plan` | Brief → goal, acceptance criteria, test seams, tasks, a test case for every criterion *(cox-factory)* |
| `build-slice` | Failing test → minimum code → the blueprint's commands, with evidence *(cox-factory)* |
| `debug` | Reproduce, prove the cause, then a failing test and the smallest fix *(cox-factory)* |
| `review` | Spec, quality and intent verdicts, findings cite a rule or criterion *(cox-factory)* |
| `prove` | Prove the change on real surfaces and check intent, with evidence *(cox-factory)* |
| `security-pass` | Only exploitable issues the diff adds, each with an exploit path *(cox-factory)* |
| `blueprint` | Create and check `.cox/blueprint/` *(cox-factory)* |
| `pr-review` | Review PRs against your blueprint, product notes and the PR's own brief *(cox-factory)* |
| `investigate` | Answer how / why / where questions with `file:line` evidence *(cox-factory)* |
| `triage` · `sentry-triage` | Turn bug reports or Sentry issues into verified, ranked tickets *(cox-factory)* |
| `babysit-pr` | Drive a PR to merge-ready *(cox-factory)* |
| `teach-me` | Learn any concept at your level, with your own code as the examples *(cox-factory)* |
| `git-workflow` | Safe conventions for branches, commits and pull requests |
| `repo-explore` | Quickly map an unfamiliar repository |
| `testing` | Find, write and run tests for a change |

The *cox-factory* skills come from [`packages/cox-factory/skills`](packages/cox-factory/skills), the same files the Claude Code plugin uses. `cox skill sync` updates them and keeps any you edited.

- **Library skills** live in `.cox/skills/<name>/` and are addressed as `cox:<name>`.
- **Bot skills** live in a bot's own folder and are addressed as `cox-bot-<id>:<name>`. Use `cox skill add <name> --bot <id>`, or **Customize** a library skill for one bot in the UI.
- Assign skills by dragging them onto a bot.

### In-app browser

Bots with the `Browser` tool drive a lightweight preview that runs as an iframe inside the UI. No Chrome, Puppeteer or Playwright needed.

<details>
<summary><b>How it works</b></summary>

1. `browser_open` starts a small reverse proxy for that site on `127.0.0.1`.
2. The proxy strips frame-blocking headers, rewrites redirects and cookies to stay on the proxy, and pipes WebSockets so hot reload keeps working.
3. It injects a bridge script (`/__cox/bridge.js`) into HTML pages.
4. The server sends commands to the bridge over the UI's WebSocket; the bridge runs them in the page and returns results.
5. A cursor in the bot's color animates each click and keystroke.

</details>

| UI tool | What it does |
|---|---|
| 🎯 Element picker | Click an element to send its selector, text and HTML to the bot's chat |
| 🖥️ Console | Page logs, errors and failed network requests |
| 🕹️ Take control | Pauses the bot's browser actions while you drive |

Opening and reading pages run without asking. Clicking and typing ask for approval (**Always allow Browser** covers them for the session). `browser_eval` always asks under its own **Browser JS** group.

> [!IMPORTANT]
> The Cox tab must stay open for bots to browse, because the page runs inside it.

- Pages on `localhost` are served under `localhost` too, so apps that check `location.hostname` behave as in a normal tab.
- Cross-origin API calls from the page (fetch/XHR) go through the proxy with your app's real origin (for example `http://localhost:4200`), so CORS allow-lists written for the dev server keep working. Cookies those APIs set are kept server-side for that API only; your browser's localhost cookies are never forwarded.

### GitHub board

Mirror a **GitHub Project (v2)** in Cox and hand cards to the Team Lead to start goal runs.

1. Open **Workspace → GitHub** and paste a project URL: `https://github.com/orgs/<org>/projects/<n>` or `https://github.com/users/<user>/projects/<n>`.
2. Cox validates it, shows the title and columns, and saves `.cox/github/project.json` (committed, so teammates share it).
3. Select one or more cards and **Hand off**. The Team Lead receives a brief with each card's body and its latest 5 comments, then starts a goal.

- GitHub stays the source of truth. Cox reads the board and only writes self-assign/unassign.
- All calls go through your `gh` CLI (`gh api graphql`). No tokens are stored.
- Missing `project` scope? Run `gh auth refresh -s project`.

Full spec: [docs/specs/github-board.md](docs/specs/github-board.md).

### Sentry

**Workspace → Sentry** lists your Sentry issues so you can hand them to a bot to fix.

1. Paste a Sentry user auth token with the `org:read`, `project:read` and `event:read` scopes. It's stored only on your machine as `SENTRY_ACCESS_TOKEN` in `runs/secrets.json`; the Sentry MCP server uses the same secret.
2. Pick the organization and projects (optionally a default environment). This is saved to `.cox/sentry.json`, which is committed.
3. Search with Sentry syntax and filter by project, environment, status, level, assignee and time period, then sort. Each issue card shows the error, its culprit, event and user counts, a 24-hour sparkline, and New / Regressed / Unhandled badges.
4. Open an issue to see its stack trace (in-app frames first, with source context), breadcrumbs, tags, request and contexts.
5. **Hand off** one or more issues to any bot, or to a new one such as a "Bug Fixer". Sending them to the Team Lead starts a goal titled `Fix WEB-1A2: …`. The brief includes the in-app frames and breadcrumbs (wrapped as untrusted data) plus steps for fixing them, and asks the bot to reference the short ID in the commit so Sentry links the fix.

- Cox only reads from Sentry. It never changes issue status.
- Sentry's data regions (US/EU) and self-hosted Sentry are supported.

### MCP servers (Connections)

**Connections** controls which external MCP servers bots can use, such as Sentry, Linear or your own. Bots run with `strictMcpConfig`, so they get only these servers, never everything configured in Claude Code.

- **Add** a preset (Sentry with OAuth sign-in, or Sentry with an access token), a custom URL, or a command. You can also import a server from **Found in Claude Code** (claude.ai connectors, user/project config, plugins).
- **Status** is shown for each server: Connected (with its tools), Needs sign-in (**Sign in** opens the OAuth page and the status updates automatically), Needs a token, Can't connect (with the error), or Off. The sidebar badge counts servers that need you.
- **Bots** can be all bots or specific ones. **Team** servers live in `.cox/mcp.json` (committed, with `${secret:NAME}` references only); **Personal** servers live in `runs/mcp.local.json`.
- **Approvals:** tools the server marks read-only run without asking under `ask-writes`. Everything else asks first, and "Always allow" covers that whole server. Every call is written to the audit log (kind `mcp`), and results are checked for prompt injection.

### Proof of work and quality gates

After QA passes, the **Verify** phase records the feature working ([spec](docs/specs/proof.md)):

- QA writes a short browser scenario once (`goto`, `click`, `fill`, `expect`, `screenshot`…). Cox starts the app from the goal's folder on a free port, runs the scenario in headless Chrome (your installed Chrome via `playwright-core`) and encodes a GIF. With **before** on, it also screenshots the starting commit.
- Quality checks: accessibility (new issues vs the base), performance (warn only), visual diff, and opt-in coverage and bundle size. A failing check raises the risk score; with the quality gate on, the goal pauses until you **Resume** or **Accept and continue** (audited).
- A failing scenario becomes a Bug task and another fix round. Infrastructure problems (no browser, the app won't start) never fail a goal.
- The **Proof** tab shows the recording, steps, before/after and checks; the PR gets a Proof section with images on the orphan `cox/proof` branch, or kept local. Settings → Proof and Quality.

### Intake: Teams, Linear, Jira and PR review

Work arrives where your team already is ([spec](docs/specs/intake.md)):

- **Microsoft Teams** without an Azure bot: an outgoing webhook brings messages in (HMAC-verified, allow-listed people, replay-protected, rate-limited, checked for prompt injection); a Workflows webhook posts Adaptive Cards for plan ready, progress, PR and done/failed. Approvals are typed commands, audited with the approver's name. Setup wizard in Settings.
- **Linear** and **Jira Cloud** pages list issues with filters; hand them to a bot like GitHub cards. Status sync is opt-in, "issue moved to state" can trigger automation, and PRs say `Fixes KEY`.
- **PR review from a link:** paste a PR URL in the web UI or run `cox pr-review`. It's checked out in its own worktree, and the Reviewer drafts a verdict, a summary and line comments against your blueprint rules, `PRODUCT.md` and the PR's own brief. Nothing reaches GitHub until you post it. Fork PRs make every shell command ask. Rules always come from the repo's default branch (usually `main`), whatever branch the PR targets. A PR in another repo (not this project or its workspace) is reviewed in a cached clone of that repo, by that repo's own blueprint, with every shell command asking until you run `cox review rerun <id> --allow-scripts`. Posting a review removes its PR checkout; the clone is kept so the next review of that repo starts fast, and `cox review cleanup --clones` deletes the clones.

#### PR review in the terminal

```bash
cox pr-review https://github.com/acme/app/pull/993   # or acme/app#993, or #993 inside the clone
```

It waits for the review, prints it, then asks:

```
Post REQUEST_CHANGES with 6 findings to acme/app#993? [y]es / [e]dit / [N]o
```

| Answer | What happens |
|---|---|
| `y` | Posts the review to GitHub as you, with the verdict it suggests |
| `e` | Opens the whole draft in `$EDITOR` (below), saves your changes, then asks again |
| `n` / Enter | Keeps the draft; post it later with `cox review post <id>` |

The draft in `$EDITOR` is one file:

```markdown
event: request-changes   <!-- comment | request-changes | approve -->

## Summary
Clicking "Export" does nothing: …

## Findings
### [blocker] src/app/orders/order-list.html:403 #a1f0c2d3
`(exportEvent)` is not handled anywhere. …

### [minor] src/app/orders/order-card.ts:88
A finding you added yourself.

## General notes
- The PR description is still the empty template.
```

Change the `event:` line, rewrite any text, delete a finding's block to drop it, or add one under a `### [blocker|major|minor|nit] path:line` heading. A mistake reopens the file with the line number, so nothing you typed is lost.

| Command | Use it for |
|---|---|
| `cox pr-review <prs…>` | Review one or more PRs, then post / edit / skip each |
| `cox pr-review <prs…> --post` | No questions: post each review when it's ready (CI, schedules) |
| `cox pr-review <prs…> --post --event comment` | Same, but always as a plain comment |
| `cox review cleanup --clones` | Delete the cached clones of other repos' PRs (cloned again when needed) |
| `cox review list` | Every review and its state |
| `cox review show <id>` | Read a review again (`--diff` adds the diff) |
| `cox review edit <id>` | Edit the whole draft in `$EDITOR`; flags (`--drop 2`, `--add path:line:text`, `--event …`) for scripts |
| `cox review post <id>` | Post with the suggested verdict (asks first; `--yes` skips) |
| `cox review rerun <id>` | Review again after the author pushed |

`<id>` is the review id (`R-1`), the PR number or `owner/repo#n`. **Approvals are never automatic:** when the review suggests approve, Cox posts a comment unless you pass `--event approve`, because an approval can satisfy branch protection.

### Team packs and skill registry

Start from a team made for your stack, and share skills ([spec](docs/specs/packs.md)):

- **Packs:** built-in **Next.js SaaS** and **Flutter app** packs bring bots, skills, goal templates and sensitive paths. `cox init --pack <name>` or `cox pack add`. `pack update` merges with your edits; on a conflict your file stays and the pack's version is written next to it as `<file>.pack-incoming`.
- **Skill registry:** install from a Cox index (sha256-verified), skills.sh, GitHub or a `.zip`/`.tgz`. You see the full `SKILL.md`, every file and any injection warnings first; nothing is ever run. `cox skill publish` packs a skill and its index entry for your own registry (nothing is uploaded). Skills → **Browse skills…** in the UI.

### Parallel builders

Add a second developer (`cox bot add "Developer 2" --role developer`) and ready tasks whose `files` don't overlap build side by side in the goal's folder. Each task is committed with the files its own run wrote; shell commands' writes go in one commit shared by the batch, and the remaining budget is split between the builders. Tasks without `files`, and multi-repo workspace goals, build one at a time.

### Appearance

**Settings → Appearance** sets an accent colour, a wallpaper behind frosted-glass panels (built-in scenes, a **Time of day** scene, or your own image) and the text size. It's personal to your browser and painted before the page renders.

### Branches, diff review and PRs

Each goal works on its own branch (`cox/g-4`) in its own folder outside your repo (`~/.cox/worktrees/<repo>-<hash>/G-4`), so bots never touch your working copy and several goals can run at once. `node_modules` is linked in, not copied.

- **Checkpoints:** every finished task is one commit (`T-3: …`). **Revert T-3** undoes just that task.
- **Changes tab:** the goal's diff grouped by task and by file, unified or split. Click a line to comment; **Request changes from Developer** sends the comments back as a fix round.
- **Open PR:** pushes the branch and runs `gh pr create`. The body is the Team Lead's report plus `Closes #n` for GitHub cards, `Fixes WEB-4X` for Sentry issues, and the security and test results.
- **Merge into my branch** (only with a clean working copy) and **Remove the goal's folder** are in the goal header menu.

### Budgets

Caps per goal and per day in **Settings → Budgets**, plus a per-goal override in the goal header.

- A warning at 80% (configurable), once per goal or day.
- At the cap the goal pauses with "Paused at its $5.00 budget"; **Add $3 and resume** continues it. Each run gets the remaining budget as its limit.
- Chats outside goals respect the daily cap too. The top bar shows "Today $3.20 / $10".

### Automation: schedules and triggers

Run the team without you. **Automation** in the sidebar lists schedules, triggers and every run.

- **Schedule from anywhere:** type a time in the goal box ("Start the dependency rules tomorrow at 9", "every weekday at 8:30") and Send becomes **Schedule**. Hand-offs have **Now / Later**, and New goal has **Schedule…**.
- **Just me or Team:** new schedules and triggers are personal (`.cox/runs/`, never committed). Switch one to **Team** to commit it (`.cox/schedules.json` / `triggers.json`) with you as its owner: it runs only on the owner's machine, so a team of five never runs it five times. Teammates see *On Kinley's machine* and can **Run it here instead** to take it over.
- **Schedules** run once or repeat (every day, weekdays, weekly, or a cron rule), and can start a goal, message a bot or hand off GitHub cards or Sentry issues. **Build without waiting for my approval** is off by default: the team plans and waits for you.
- **Triggers** read like a sentence: *When Sentry reports a new fatal issue, hand it to Bug Fixer and stop after the plan.* Sources: new Sentry issues, GitHub cards moved to a column, failed goals. Limits: runs per day, budget per run, quiet hours.
- **History** shows each run with its result, goal and cost; failures also land in the Inbox.
- **Background mode** (macOS): `cox daemon install` (or **Settings → Runner**) adds a LaunchAgent so schedules fire with the tab closed while the Mac is awake. `cox start` then opens the running instance.
- A missed one-off (Cox was off for more than 12 hours) is skipped and listed, never run late by surprise.

### Morning brief and digest

After two or more hours away, the Inbox opens with **While you were away**: goals finished, PRs ready, what needs you, and what it cost. **Settings → Integrations → Digests** sends a one-line daily summary to Slack or Teams at a time you pick.

### Bot memory

Each bot keeps `bots/<dir>/memory.md` (committed): conventions it learned about the repo, added to its context. Bots suggest notes with a `memory_note` tool; you **Keep** or **Ignore** them in the bot's **Memory** tab, and can edit, pin or delete any note.

### Goal templates

**New goal** offers Bug fix, New endpoint, Refactor and Dependency upgrade, each with its own fields and guidance for the Planner. Templates live in `.cox/goal-templates/*.md` and can be edited or added.

### Shared team room

Teammates join your Cox from their own browser to watch, approve, comment and start goals. Your machine still runs everything: bots, git, tokens and secrets never leave it ([spec](docs/specs/multiplayer.md)).

| Role | Can |
|---|---|
| **Owner** | Everything (the person who ran `cox start`; only from this machine) |
| **Approver** | Approve or deny, answer questions, approve plans, start goals, message bots, Stop, comment |
| **Viewer** | Read goals, changes, proof, the map, insights and comments |

- **Settings → Team room** creates per-person links that are signed, expire and can be revoked at once. Access over the **local network** or a **Cloudflare tunnel** are separate switches, off by default and off again after every restart. Your own start link never works remotely.
- Roles are enforced on the server for every request and message. Members never see secrets, integrations, MCP, automation or the in-app browser.
- Presence avatars, a goal **Discussion** tab with @mentions, and per-person notifications (Inbox → **For you**). Audit entries name who acted.

### Sentry autopilot and design match

- **Incident autopilot** ([spec](docs/specs/autopilot.md)): a Sentry trigger (new issue, or a spike) or **Run autopilot** on an issue starts a reproduce-first goal. Cox checks the test itself: it must fail on the starting commit and pass on the fix. A confidence score comes from that evidence, the blast radius on the map and the risk score. A PR opens on its own only when the trigger, Settings → Autopilot (off by default), the score and the check all allow it.
- **Implement a design:** a goal template with a Figma frame link or an uploaded image. Verify renders the page at the frame size and scores it against the design, with a diff image, side by side on the Proof tab.

### Providers and the learning loop

- **Providers** (experimental, [spec](docs/specs/engine.md)): run phases on **Codex**, **Gemini CLI** or any **OpenAI-compatible** endpoint, each with a fallback chain and Claude as the last resort. A run moves to the next provider only if it failed before any tool call (not installed, signed out, rate limit, outage). Settings → Providers shows status, guarantees and a cost-per-goal preview.
- **Learning loop:** goal outcomes, A/B experiments on a bot's skills or instructions, suggestions you apply with a click (add a skill, try a cheaper model), and read-only replay evals of a goal's planning. Insights → Experiments.

### Workspaces and multi-repo projects

A workspace holds projects; a project is several repos worked on as one: one team, one board, one map ([spec](docs/specs/workspaces.md)).

```bash
cox workspace create acme
cox project create acme/shop ./web ./api ./mobile   # the first repo hosts the team
cox start --project acme/shop
```

- The Planner plans per repo; each repo a goal touches gets its own folder, branch, checkpoints, changes and linked PR (Part i of n).
- The map links repos through HTTP routes, OpenAPI, GraphQL, tRPC and shared packages; confirm, hide or add links.
- Security scans, the dependency guard, risk, publish gates and autopilot cover every repo a goal touched. Other repos' Sentry projects and MCP servers are offered too.

### Approve from your phone

**Settings → Remote approvals** opens a temporary link (via `cloudflared`) with a QR code. The phone page can only approve or deny requests, answer bot questions and approve plans; nothing else is reachable. The link expires (1–24 h, default 8 h) and can be revoked.

### Replay and Insights

- **Replay:** a goal's **Timeline** tab plays back what each bot did, lane by lane, with the cost building up.
- **Insights:** goals finished and how many needed help, spend per day against the cap, approval wait, success per bot, and why runs fail.

### Approvals and permission modes

Every tool call passes through a server-side **permission gate**.

| Mode | Reads | Edits / Bash / page actions | `alwaysAsk` commands |
|---|---|---|---|
| `ask-all` | Ask | Ask | Ask (sticky) |
| `ask-writes` *(default)* | Allowed | Ask | Ask (sticky) |
| `auto` | Allowed | Allowed | Ask (sticky) |

- **Always allow** approves a whole group (for example `Bash` or `Browser`) for the rest of the server session.
- **Sticky** asks, for `alwaysAsk` commands, can never be session-allowed.
- `alwaysAsk` matches every segment of a command (split on `;`, `&&`, `||`, `|` and newlines) after stripping env assignments and `sudo` / `env` / `exec` / `command` wrappers. So `cd x && FOO=1 sudo git push` still asks.
- Cox's own host tools (task, delegate, human) never ask.

### Todos

Notes to yourself for next time: `cox todo add "finish the export edge cases"`, then `cox todo` when you're back. The same list sits at the top of the web UI's Inbox and of `cox ui` (Inbox → Your todos), kept live in both; `cox start` and `cox ui` remind you what's open. When one turns into real work, `cox todo goal 3` (or the rocket button, or `G`) hands it to the team as a goal. Todos are yours alone: they live in `.cox/runs/todos.json`, aren't committed, and team-room members never see them.

### Inbox and desktop alerts

Bots notify you when a plan is ready, they have a question, they're blocked, or a goal finishes or fails. Notifications land in the inbox (bell in the top bar) and can also trigger:

| Platform | System notification | Sound | Voice |
|---|---|---|---|
| macOS | `terminal-notifier` (click opens Cox) or `osascript` | ✅ 14 system sounds | ✅ `say` |
| Linux | `notify-send` | ✅ `canberra-gtk-play` / `paplay` | ✅ `spd-say` / `espeak` |
| Other | — | — | — |

Alerts are personal preferences and default to **only when I'm away** (the Cox tab isn't focused).

### Usage, ledger and audit log

- **Usage:** cost, tokens and rate-limit status per run, plus your account's plan usage while the UI is open.
- **Run ledger** (`runs/ledger.jsonl`): one row per bot run with goal, bot, model, cost, tokens, duration and tool counts.
- **Audit log** (`runs/audit.jsonl`, append-only): every shell command, file write, push, PR, GitHub write and approval, with who decided it (`human`, `policy`, `session`, `bot`, `system`).

---

## 📟 CLI reference

```text
cox <command> [options]
```

<details open>
<summary><b><code>cox init</code></b>: scaffold <code>.cox/</code></summary>

Copies default bots, skills and config into `.cox/` and adds `runs/` to `.gitignore`. Never overwrites existing files, so it's safe to re-run after upgrading to pick up new templates.

- `--private`: keep the whole `.cox/` out of git for just you, via `.git/info/exclude` (your `.gitignore` is not touched). `cox start --private` does the same when it sets up a new project.

</details>

<details open>
<summary><b><code>cox share</code></b>: switch a private setup to shared</summary>

Removes the private exclude line and adds `.cox/runs/` to `.gitignore`, so you can commit bots, skills and settings for the team. `cox doctor` shows which mode you're in.

</details>

<details open>
<summary><b><code>cox start</code></b>: start the server and UI</summary>

| Option | Default | Description |
|---|---|---|
| `-p, --provider <name>` | `claude` | Agent provider |
| `-m, --model <id>` | from config | Default model for bots |
| `--port <n>` | `4317` (from config) | Server port |
| `--no-open` | — | Don't open the browser |
| `--private` | — | When setting up, keep `.cox/` out of git for just you |
| `--workspace <name>` | — | Open a [multi-repo workspace](#multi-repo-workspaces) instead of this folder |

If Cox is already running for the repo (for example in background mode), `start` opens that instance instead of starting a second one.

</details>

<details open>
<summary><b><code>cox goal</code> / <code>cox inbox</code> / <code>cox stop</code></b>: the factory from the terminal</summary>

| Command | Description |
|---|---|
| `cox goal "<brief>"` | Start a goal and follow it (`--auto`, `--pr`, `--draft`, `--merge`, `--detach`, `--json`, `--timeout <min>`, `-t <template> -f key=value`, `--budget <usd>`, `--security auto\|always\|off`) |
| `cox goal list [--all]` | Goals grouped: needs you, in progress, finished |
| `cox goal show <id>` | Plan, tasks, spend, branch, PR, proof, report |
| `cox goal watch <id>` | Follow a goal live and answer what it needs |
| `cox goal approve <id>` | Approve the plan |
| `cox goal changes <id> "<feedback>" [--file path:line]` | Re-plan before the build, a fix round after |
| `cox goal pr <id> [--draft]` / `merge <id>` | Ship it |
| `cox goal diff <id> [--full]` | Changed files (and diffs) |
| `cox goal pause\|resume\|cancel\|cleanup\|delete <id>` | Control a goal |
| `cox goal templates` | Goal templates and their fields |
| `cox todo [text]` · `add` · `done` · `undo` · `edit` · `rm` · `clear` · `goal <n>` | Your notes for next time in this project (also in the web Inbox and `cox ui`); `goal` hands one to the team |
| `cox goal plan <id> [--file brief\|plan\|decisions\|review] [--edit]` | The goal's plan folder; `--edit` opens `plan.md` in `$EDITOR` (your edits win) |
| `cox pr-review <links…> [--bot <id>] [--post [--event <type>]] [--no-wait]` | Review PRs the cox-factory way (blueprint rules, product notes, the PR's brief and linked issues), wait and print each draft. Posts nothing, unless `--post`: then each review goes to GitHub when ready (an AI approval is posted as a comment unless `--event approve`) |
| `cox skill sync [--force] [--no-assign]` | Pull cox-factory's skills into the library and give bots their role's skills (your edits kept) |
| `cox blueprint` / `blueprint init [--stack <s>]` / `lint` / `stacks` | The project's blueprint: show it, start one from a stack preset, check it |
| `cox inbox` | Everything waiting on you; `cox inbox answer <id> "…"`, `allow <id> [--always]`, `deny <id>` |
| `cox stop` | Stop the server for this repo or `--project` |
| `cox mcp` / `cox claude setup` | The factory as MCP tools for Claude Code |

Every command takes `--project <workspace>/<name>`; ids can be short (`4` for `G-4`). Exit codes: 0 done, 1 failed or error, 2 needs you.

</details>

<details>
<summary><b><code>cox daemon install</code> / <code>uninstall</code> / <code>status</code></b>: background mode (macOS)</summary>

Installs a LaunchAgent (`~/Library/LaunchAgents/dev.cox.<repo>-<hash>.plist`) that runs `cox start --no-open` for this repo at login and keeps it running, so schedules and triggers fire with the tab closed. Output goes to `.cox/runs/daemon.log`.

| Option | Default | Description |
|---|---|---|
| `--port <n>` | from config | Port for the background server |
| `-p, --provider <name>` | from config | Agent provider |

</details>

<details>
<summary><b><code>cox bot add &lt;name&gt;</code> / <code>bot list</code></b>: manage bots</summary>

| Option | Default | Description |
|---|---|---|
| `-r, --role <role>` | `custom` | Role label |
| `--reports-to <id>` | `team-lead` | Manager bot id |

```bash
cox bot add "Docs Writer" --role docs
cox bot list
```

</details>

<details>
<summary><b><code>cox skill add &lt;name&gt;</code> / <code>skill list</code></b>: manage skills</summary>

| Option | Default | Description |
|---|---|---|
| `-d, --description <text>` | `""` | When the skill should be used |
| `-b, --bot <id>` | — | Create it in a bot's own folder instead of the shared library |

```bash
cox skill add api-design -d "Use when designing or changing HTTP endpoints"
cox skill add release-notes --bot reviewer
```

Names must match `^[a-z0-9][a-z0-9-]*$`.

Install and share skills ([registry](#team-packs-and-skill-registry)); every skill is shown in full before it's written, and nothing is run:

```bash
cox skill install skills-sh:<owner>/<repo>/<skill>   # also github:<owner>/<repo>[/<skill>], index:<registry>/<name>, an https .tgz/.zip, or a local folder
cox skill update <name>       # fetch the latest copy, show it, replace yours if you agree
cox skill validate <name>     # check it against the SKILL.md format
cox skill publish <name>      # write <name>-<version>.tgz and its index entry (nothing is uploaded)
```

</details>

<details>
<summary><b><code>cox pack</code></b>: team packs for your stack</summary>

```bash
cox pack list                 # built-in packs (nextjs-saas, flutter-app), which fit this repo, what's installed
cox pack add nextjs-saas      # or a pack folder; also: cox init --pack nextjs-saas
cox pack update [name]        # merges with your edits; conflicts keep your file and write <file>.pack-incoming
cox pack remove <name>        # files you edited stay
```

</details>

<details>
<summary><b><code>cox workspace</code> / <code>cox project</code></b>: workspaces of multi-repo projects</summary>

```bash
cox workspace create <name>                  # a workspace holds projects
cox workspace list | show <name> | delete <name> [--force]
cox project create <ws>/<name> <paths...>    # the first repo is primary unless --primary; a bare name goes in "default"
cox project add|remove <ref> <path-or-repo>
cox project primary <ref> <repo>             # which repo hosts the team, board and settings
cox project list | show <ref> | map <ref> | move <ref> <ws> | delete <ref>
cox start --project <ws>/<name>
```

They live in `~/.cox/workspaces/<ws>/`. Older `workspace` configs move into the `default` workspace on first use; `--workspace` still works. Deleting never touches the repos.

</details>

<details>
<summary><b><code>cox context</code></b>: the repo context map</summary>

```bash
cox context build            # facts + module cards (--no-cards: facts only, --only <id>: one module)
cox context sync             # update since the last sync; rewrite only cards that need it
cox context status           # modules, fresh / stale / missing cards, index size
cox context export           # copy INDEX.md into a marked block in CLAUDE.md / AGENTS.md
```

`init` builds the facts automatically; cards are opt-in because they cost a little (about 2¢ each).

</details>

<details open>
<summary><b><code>cox doctor</code></b>: check the environment</summary>

Checks Node version (≥ 20), `git`, `git config user.email`, that you're in a git repo, `gh auth status`, the `claude` CLI, `ANTHROPIC_API_KEY`, and whether `.cox/` exists.

```text
✔ node 22.11.0
✔ git: git version 2.47.0
✔ git user: you@example.com
✔ git repo: /Users/you/your-project
✔ gh auth: github.com
✔ claude CLI: 2.1.0 (Claude Code)
• ANTHROPIC_API_KEY not set (uses your Claude Code login instead)
✔ .cox/ present
```

</details>

---

## 📂 Project layout

```text
your-project/
└── .cox/
    ├── config.json                   # provider, model, port, permission mode, alwaysAsk
    ├── settings.json                 # team settings: models per phase, budgets, security
    ├── .claude-plugin/plugin.json    # makes .cox/ a local Claude plugin
    ├── bots/
    │   ├── 01-team-lead/bot.md       # frontmatter + persona prompt
    │   ├── 02-planner/bot.md
    │   ├── 03-developer/bot.md
    │   ├── 04-qa/bot.md
    │   ├── 05-reviewer/bot.md
    │   └── 06-security-auditor/bot.md
    ├── skills/
    │   └── <name>/SKILL.md           # shared skill library
    ├── github/project.json           # GitHub board config (when connected)
    ├── sentry.json                   # Sentry org/projects for the Sentry page (token is a local secret)
    ├── mcp.json                      # team MCP servers (${secret:NAME} references only)
    ├── schedules.json                # team schedules (each runs on its owner's machine)
    ├── triggers.json                 # team "when … then …" automation
    ├── goal-templates/*.md           # New goal templates (fields + planner guidance)
    ├── context/
    │   ├── INDEX.md                  # repo map bots read first (~1.5k tokens)
    │   └── modules/<id>.md           # module cards, your notes and decisions
    └── runs/                         # gitignored, yours only:
        ├── board.json                #   goals + tasks
        ├── schedules.json, triggers.json  # personal automation
        ├── settings.local.json       #   your settings overrides
        ├── config.local.json         #   your port / model / permission mode
        ├── context/graph.json        #   fact graph cache
        └── …                         #   events, sessions, ledger, audit, findings, uploads, secrets
```

### What's shared and what's yours

| Shared (committed) | Yours (`runs/`, never committed) |
|---|---|
| Bots, skills, goal templates, bot memory, context map and cards | Goals and tasks |
| `settings.json`, `config.json` (team defaults) | Personal overrides: `settings.local.json`, `config.local.json` |
| `mcp.json`, `sentry.json`, `github/project.json` | Your own MCP servers, secrets and tokens |
| Team schedules and triggers (run on the owner's machine) | Personal schedules and triggers |
| | Sessions, ledger, audit log, findings, uploads |

In Settings, **Save changes for: Team · Just me** picks where a change goes; sections you've overridden show **Just for you · Reset**. Prefer to keep Cox entirely to yourself? Use `cox init --private`.

> [!TIP]
> Commit everything except `runs/`. Teammates get the same bots, skills, settings and board config, while goals, tasks and personal automation stay on your machine. Edit any file by hand and the UI updates live.

---

## ⚙️ Configuration

### `.cox/config.json`

```json
{
  "version": 1,
  "provider": "claude",
  "model": "claude-opus-5-5",
  "port": 4317,
  "permissionMode": "ask-writes",
  "alwaysAsk": ["git push", "git reset --hard", "git clean", "rm -rf", "gh pr merge", "gh repo delete", "npm publish"]
}
```

| Key | Type | Default | Description |
|---|---|---|---|
| `version` | `1` | `1` | File format version |
| `provider` | `"claude"` | `"claude"` | Agent runtime |
| `model` | string | `claude-opus-5-5` | Default model for every bot |
| `effort` | `low` \| `medium` \| `high` \| `xhigh` \| `max` | model default | Default reasoning effort |
| `port` | number | `4317` | Server port |
| `permissionMode` | `ask-all` \| `ask-writes` \| `auto` | `ask-writes` | See [permission modes](#approvals-and-permission-modes) |
| `alwaysAsk` | string[] | see above | Command prefixes that always need approval |

### `.cox/settings.json`

Team-wide and committed. Every field has a default, so you only write what you change.

<details>
<summary><b>Full example with defaults</b></summary>

```json
{
  "version": 1,
  "models": {
    "planning":  { "model": "claude-opus-5-5", "effort": "high" },
    "build":     {},
    "security":  {},
    "testing":   {},
    "reporting": { "model": "claude-sonnet-5-5" }
  },
  "budgets": {
    "perGoalUsd": null,
    "perDayUsd": null,
    "warnAt": 0.8
  },
  "security": {
    "review": "auto",
    "blockOn": "critical",
    "riskGates": true,
    "sensitivePaths": ["**/auth/**", "**/*auth*", "**/payment*/**", "**/billing/**", "**/migrations/**", "**/*.sql", "**/.env*", "**/secrets/**"]
  },
  "worktrees": { "enabled": true },
  "audit": { "retentionDays": 90 }
}
```

</details>

| Key | Description |
|---|---|
| `models.<phase>` | Model and effort per workflow phase (`planning`, `build`, `security`, `testing`, `reporting`). Resolution order: phase → bot → project default. |
| `budgets.perGoalUsd` / `perDayUsd` | USD caps; `null` means no cap |
| `budgets.warnAt` | Warn at this fraction of a cap (0.1–1) |
| `security.review` | `auto` (on for medium+ risk or sensitive paths), `always`, `off`. See [security review](#security-review-and-scanning). |
| `security.blockOn` | `critical`, `warning` or `none`: findings at or above this block commits and PRs until approved |
| `security.riskGates` | High-risk goals add approval gates before Test and before the PR |
| `security.sensitivePaths` | Globs that always trigger the security step |
| `worktrees.enabled` | Run goals in isolated git worktrees *(planned)* |
| `audit.retentionDays` | How long audit entries are kept |

> `worktrees` is accepted and saved now but not used yet; see the [roadmap](docs/roadmap.md).

### Bot files: `bots/<id>/bot.md`

```markdown
---
name: Developer
role: developer
color: "#22c55e"
avatar: "🛠️"
reportsTo: team-lead
model: claude-opus-5-5        # optional, overrides project default
effort: high                  # optional
tools: [Read, Grep, Glob, Edit, Write, Bash, Browser]
skills: [git-workflow, testing]
---
You are the Developer. You implement one board task at a time.
...
```

| Field | Default | Description |
|---|---|---|
| `name` | *required* | Display name |
| `role` | `custom` | Role; the goal runner looks for `lead`, `planner`, `developer`, `security` and `qa` |
| `color` | `#64748b` | UI color and browser cursor color |
| `avatar` | `🤖` | Emoji avatar |
| `model`, `effort` | project default | Per-bot model and effort |
| `reportsTo` | — | Manager bot id. Builds the org chart and `delegate` targets. |
| `tools` | `[Read, Grep, Glob]` | Tools the bot may use (see [tools](#-tools-reference)) |
| `skills` | `[]` | Library skill names |

The folder name (`03-developer`) sets ordering; the part after the number is the bot id.

### Skill files: `skills/<name>/SKILL.md`

```markdown
---
name: api-design
description: Use when designing or changing HTTP endpoints.
---
# API design

1. ...
```

The `description` tells the model when to use the skill. Keep it specific. Extra files next to `SKILL.md` (scripts, references) are available to the skill.

### Environment variables

| Variable | Description |
|---|---|
| `ANTHROPIC_API_KEY` | Used when set; otherwise your Claude Code login is used |
| `COX_DEV_ORIGIN` | Dev only: allow the Next.js dev server origin (e.g. `http://localhost:3000`) |
| `NEXT_PUBLIC_COX_API` | Dev only: API base URL for the UI dev server |
| `COX_FACTORY` | `off` turns off the built-in factory layer (role rules, guard, plan folder) for this run |

---

## 🧰 Tools reference

<details>
<summary><b>Built-in tools</b> (assigned in <code>tools:</code>)</summary>

| Tool | Kind | Asks in `ask-writes`? |
|---|---|---|
| `Read`, `Grep`, `Glob` | Read files | No |
| `WebSearch`, `WebFetch` | Web | No |
| `TodoWrite`, `Skill` | Planning, skills | No |
| `Edit`, `MultiEdit`, `Write`, `NotebookEdit` | Modify files | Yes |
| `Bash` | Shell | Yes (`alwaysAsk` always) |
| `Browser` | Enables the `browser_*` host tools | See below |

</details>

<details>
<summary><b>Host tools</b> (provided by Cox)</summary>

| Tool | Who gets it | Asks? | Description |
|---|---|---|---|
| `task_list`, `task_get` | All bots | No | Read the board |
| `task_create`, `task_update`, `task_delete` | All bots | No | Change the board |
| Planning tools (`plan_overview`, …) | Planner role | No | Write the goal's plan overview |
| `security_finding` | Security reviewers | No | Record a security finding on the goal under review |
| `delegate` | Bots with reports | No | Send work to a report and wait for the result |
| `ask_human` | All bots | No | Ask you a question and wait for the answer |
| `context_overview`, `context_module`, `context_find`, `context_deps`, `context_impact` | All bots | No | Read the repo context map: modules, cards, code search, what uses what, impact of a change |
| `notify_human` | All bots | No | Send you an inbox notification |
| `browser_open` | `Browser` | No | Open a URL in the preview |
| `browser_snapshot` | `Browser` | No | The page as text with `[ref=…]` handles |
| `browser_wait_for` | `Browser` | No | Wait for text or a selector |
| `browser_back` | `Browser` | No | Go back |
| `browser_console` | `Browser` | No | Last 60 console lines |
| `browser_click` | `Browser` | Yes | Click a ref |
| `browser_type` | `Browser` | Yes | Type into a ref |
| `browser_press` | `Browser` | Yes | Press a key |
| `browser_eval` | `Browser` | Always (separate group) | Run JavaScript in the page |

</details>

---

## 🔐 Security model

Cox runs agents that can change files and run commands on your machine. It's designed so you decide what they're allowed to do.

| Layer | Protection |
|---|---|
| **Network** | Server binds to `127.0.0.1` only |
| **Auth** | Random per-run token required on every HTTP request (`x-cox-token` or `?t=`) and WebSocket (closed with `4401` if wrong) |
| **Approvals** | Enforced server-side by the permission gate, not only in the UI |
| **Dangerous commands** | `alwaysAsk` prefixes always ask and can't be session-allowed |
| **Credentials** | None stored. Bots inherit your shell's git config, credential helper or SSH agent, and `gh auth`, so commits and PRs are made as you. |
| **Publish gate** | Commits, pushes and PRs wait while blocking security findings are open |
| **Untrusted content** | Browser pages and GitHub cards are labeled untrusted; injection attempts are flagged |
| **Git** | Bots commit on `cox/<goal-id>` branches and are instructed never to push |
| **Local secrets** | Webhook URLs and similar live in `.cox/runs/` (gitignored) |
| **Audit** | Append-only log of commands, writes, pushes, PRs and approvals |
| **OS commands** | Alerts call OS tools with argv arrays, never through a shell |

> [!WARNING]
> `permissionMode: "auto"` lets bots edit files and run most commands without asking. Use it only in repos where you're comfortable with that, ideally with a clean working tree.

Found a vulnerability? Please report it privately. See [SECURITY.md](SECURITY.md).

---

## 🏗️ Architecture

Cox is one local Node server with several ways in. The web UI, the `cox` CLI and terminal app, Claude Code and your phone all talk to the same server. The server runs a team of bots on your repo through a provider (Claude by default), streams everything live, and stops at a permission gate whenever a bot wants to do something risky. Three deeper dives:

- **This page**: the whole system.
- **[web/ARCHITECTURE.md](web/ARCHITECTURE.md)**: how the web UI is built.
- **[cox-factory architecture](packages/cox-factory/docs/architecture.md)**: the `/cox-mode` software factory, its agents and how it keeps intent.

```mermaid
flowchart LR
    subgraph Clients["Ways in"]
        direction TB
        UI["Web UI<br/>Next.js static export"]
        CLI["cox CLI · cox ui (TUI)<br/>cox goal · cox chat"]
        CC["Claude Code<br/>cox plugin + cox mcp"]
        PHONE["Phone<br/>remote approvals page"]
        MATES["Teammates<br/>shared room"]
    end

    subgraph Server["Cox server · 127.0.0.1 · per-run token"]
        direction TB
        API["HTTP API · Hono"]
        WS["WebSocket hub"]
        subgraph Engine["Work engine"]
            direction TB
            GOALS["Goal runner<br/>plan → build → review → proof → ship"]
            TEAM["Team of bots<br/>context builder · host tools"]
            GATE["Permission gate<br/>+ prompt-injection guard"]
        end
        AUTO["Automation<br/>schedules · triggers · brief"]
        INTAKE["Intake<br/>GitHub · Sentry · Linear · Jira · Teams"]
        CTX["Repo context map<br/>cards · deps · ask the codebase"]
        SEC["Security<br/>scanner · findings · publish gate"]
        PROOF["Proof<br/>scenarios · recordings"]
        PREV["Preview proxy<br/>in-app browser"]
        BOOKS["Ledger · audit · usage · budgets"]
    end

    subgraph Providers["Providers"]
        direction TB
        CLAUDE["Claude Agent SDK"]
        OTHERS["Codex · Gemini<br/>OpenAI-compatible"]
    end

    subgraph Disk["Your machine"]
        direction TB
        COX[".cox/<br/>bots · skills · blueprint · config"]
        PLAN[".plans/<br/>one folder per goal"]
        REPO["Your repo<br/>+ goal worktrees"]
        GH["git · gh CLI"]
    end

    UI <--> API
    UI <--> WS
    CLI <--> API
    CC <--> API
    PHONE <--> API
    MATES <--> WS

    API --> GOALS
    AUTO --> GOALS
    INTAKE --> GOALS
    GOALS --> TEAM --> GATE --> CLAUDE
    GATE --> OTHERS
    TEAM --> CTX
    GOALS --> SEC
    GOALS --> PROOF
    PROOF --> PREV
    TEAM --> BOOKS
    TEAM -. "live events" .-> WS

    CLAUDE --> REPO
    OTHERS --> REPO
    TEAM --> COX
    GOALS --> PLAN
    GOALS --> GH
    CTX --> REPO
```

**A goal, end to end:**

```mermaid
sequenceDiagram
    actor You
    participant In as Web UI / CLI / Claude Code
    participant Srv as Cox server
    participant Bots as Bots (via provider)
    participant Repo as Repo + .plans/

    You->>In: "Add bulk price import" (or a GitHub card, a Sentry error, a schedule)
    In->>Srv: start goal
    Srv->>Bots: scout · readback · plan
    Bots->>Repo: .plans/840-…/brief.md, plan.md
    Srv-->>You: ⛔ approve the plan (you may edit plan.md)
    You->>Srv: go
    loop each task
        Srv->>Bots: build (fresh builder) → review (fresh reviewer)
        Bots->>Srv: tool call
        Srv-->>You: ⛔ only risky calls ask (push, rm -rf, protected files)
        Bots->>Repo: commits on cox/goal branch
    end
    Srv->>Bots: proof · security · final review (spec, quality, intent)
    Srv-->>You: ready: diff, proof, rulings
    You->>Srv: open PR / merge
```

| Path | Contents |
|---|---|
| [`src/cli/`](src/cli) | `cox` commands, the terminal app (`tui/`), the server client and MCP bridge (`factory/`) |
| [`src/server/http/`](src/server/http) | Hono app, token auth, routes, static UI |
| [`src/server/realtime/`](src/server/realtime) | WebSocket hub and handler |
| [`src/server/workflow/`](src/server/workflow) | Goal runner, phase prompts, role resolution |
| [`src/server/agents/`](src/server/agents) | Team, permission gate, session store, context builder, host tools |
| [`src/server/providers/`](src/server/providers) | `Provider` interface, router, Claude, Codex, Gemini and OpenAI-compatible providers |
| [`src/server/automation/`](src/server/automation) | Schedules, triggers, natural-language times, morning brief |
| [`src/server/intake/`](src/server/intake), [`integrations/`](src/server/integrations) | GitHub Projects, Sentry, Linear, Jira, Teams hand-off |
| [`src/server/context/`](src/server/context) | Repo context map, module cards, knowledge and ask-the-codebase |
| [`src/server/security/`](src/server/security) | Scanner, dependency guard, risk score, findings store, publish gate, injection guard |
| [`src/server/proof/`](src/server/proof), [`preview/`](src/server/preview) | Proof scenarios and recordings; reverse proxy and bridge for the in-app browser |
| [`src/server/room/`](src/server/room), [`remote/`](src/server/remote) | Shared team room; phone approvals and tunnel |
| [`src/server/services/`](src/server/services) | Alerts, notifications, ledger, audit, uploads, account usage, models |
| [`src/server/watch/`](src/server/watch) | `.cox/` file watcher (chokidar) |
| [`src/core/`](src/core) | Project paths, file repositories, git helpers, packs, workspaces |
| [`src/shared/`](src/shared) | Zod schemas, enums, types shared with the UI |
| [`web/`](web) | Next.js + shadcn/ui ([architecture](web/ARCHITECTURE.md)) |
| [`packages/cox-factory/`](packages/cox-factory) | The software factory as a Claude Code plugin ([architecture](packages/cox-factory/docs/architecture.md)) |
| [`templates/`](templates) | Default bots, skills, goal templates, packs and config |

### HTTP API

All routes are under `/api` and require the token.

<details>
<summary><b>Endpoints</b></summary>

| Area | Method & path |
|---|---|
| Info | `GET /info` · `GET /models` · `PATCH /config` |
| Bots | `GET /bots` · `POST /bots` · `PATCH /bots/:id` · `DELETE /bots/:id` · `POST /bots/:id/reset` |
| Bot skills | `PUT /bots/:id/skills/:name` · `DELETE /bots/:id/skills/:name` · `POST /bots/:id/skills/:name/customize` |
| Skills | `GET /skills` · `PUT /skills/:name` · `DELETE /skills/:name` |
| Tasks | `GET /tasks` · `POST /tasks` · `PATCH /tasks/:id` · `DELETE /tasks/:id` |
| Goals | `GET /goals` · `POST /goals` · `PATCH /goals/:id` · `DELETE /goals/:id` · `POST /goals/:id/{approve,pause,resume,cancel,replan}` |
| Factory | `GET /blueprint` · `POST /blueprint/init` · `GET\|PUT /goals/:id/plan` (the plan folder; PUT saves your `plan.md`) |
| GitHub | `GET/PUT/PATCH/DELETE /github` · `POST /github/sync-columns` · `GET /github/items` · `GET /github/items/:id` · `POST /github/items/:id/assign` · `POST /github/handoff` |
| Sentry | `GET/PUT/DELETE /sentry` · `PUT /sentry/token` · `GET /sentry/{orgs,projects,environments}` · `GET /sentry/issues` · `GET /sentry/issues/:id` · `POST /sentry/handoff` |
| Automation | `GET /automation` · `GET /automation/next` · `GET /automation/history` · `POST /schedule/parse` · `GET/POST /schedules` · `PATCH/DELETE /schedules/:id` · `POST /schedules/:id/run-now` · `GET/POST /triggers` · `PATCH/DELETE /triggers/:id` · `POST /triggers/:id/test` · `GET /brief` · `POST /brief/dismiss` · `GET /runner` · `POST /runner/{install,uninstall}` |
| MCP | `GET /mcp` · `GET /mcp/presets` · `POST /mcp/refresh` · `POST /mcp/servers` · `POST /mcp/import` · `PATCH/DELETE /mcp/servers/:name` · `PUT /mcp/servers/:name/secrets` · `POST /mcp/servers/:name/sign-in` |
| Alerts | `GET /alerts` · `PUT /alerts` · `POST /alerts/test` |
| Settings & governance | `GET /settings` · `PATCH /settings` · `GET /ledger` · `GET /audit` · `GET/PUT /integrations` |
| Security | `GET /security/findings` · `POST /security/findings/:id/resolve` · `POST /security/scan` |
| Uploads | `POST /uploads` · `GET /uploads/:id` · `GET /uploads/:id/meta` |
| Files | `GET /files` (repo file search for `@` mentions, max 100) |

</details>

### WebSocket protocol

Connect to `/ws?t=<token>`. Messages are JSON.

<details>
<summary><b>Message kinds</b></summary>

**Server → UI** (`kind`):

| Kind | Payload |
|---|---|
| `hello` | Initial state and recent event history (last 3,000 events) |
| `event` | Agent event: `bot_status`, `user_message`, `message`, `tool_call`, `tool_result`, `permission_request`, `permission_resolved`, `delegation`, `run_done`, `usage`, `rate_limit`, `error` |
| `stream` | Token deltas: `text_start`, `text`, `thinking`, `tool_start` |
| `state` | Full state after a file change: `bots`, `skills`, `tasks`, `goals`, `settings`, `config` |
| `preview`, `console`, `bridge_cmd` | In-app browser |
| `account` | Plan usage |
| `notification` | Inbox item |

**UI → server** (`type`): `send`, `stop`, `permission`, `answer`, `focus`, `presence`, `notifications_read`, `browser_open`, `browser_close`, `browser_control`, `bridge_ready`, `bridge_console`, `bridge_result`.

</details>

---

## 🧑‍💻 Development

```bash
npm install && npm --prefix web install
```

| Script | Description |
|---|---|
| `npm run build` | Build UI (`next build` static export → `dist/ui`) then CLI (`tsup` → `dist/cli.js`) |
| `npm run build:cli` | CLI and server only |
| `npm run build:web` | UI only |
| `npm run dev:web` | Next.js dev server pointed at `http://localhost:4317` |
| `npm test` | Vitest |
| `npm run typecheck` | `tsc` for server and UI |
| `npm run lint` | UI lint |
| `npm run check` | typecheck + lint + test |

<details>
<summary><b>UI hot reload against a running server</b></summary>

```bash
# terminal 1, in a test project
COX_DEV_ORIGIN=http://localhost:3000 cox start --no-open

# terminal 2, in this repo
npm run dev:web
# open http://localhost:3000/?t=<token from terminal 1>
```

</details>

<details>
<summary><b>Adding a provider</b></summary>

1. Implement the `Provider` interface from [`src/server/providers/provider.ts`](src/server/providers/provider.ts) in a new folder under `src/server/providers/`.
2. Add an id to `ProviderId` in [`src/shared/enums.ts`](src/shared/enums.ts).
3. Register a factory in [`src/server/providers/registry.ts`](src/server/providers/registry.ts).
4. Start with `cox start --provider <id>`.

</details>

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow.

---

## 🩺 Troubleshooting

<details>
<summary><b>Bots fail with an auth error</b></summary>

Run `claude` once and log in, or set `ANTHROPIC_API_KEY`. Check with `cox doctor`.

</details>

<details>
<summary><b>The UI says the token is invalid</b></summary>

Tokens are per run. Restarting `cox start` issues a new one; use the newly printed URL.

</details>

<details>
<summary><b>Port 4317 is already in use</b></summary>

Another Cox is probably running. Stop it, or use `cox start --port 4400` (or set `port` in `config.json`).

</details>

<details>
<summary><b>Bots can't browse</b></summary>

- The bot needs `Browser` in its `tools`.
- The Cox tab must stay open.
- Is **Take control** on? Bot actions are paused while you drive.

</details>

<details>
<summary><b>GitHub board says the <code>project</code> scope is missing</b></summary>

```bash
gh auth refresh -s project
```

</details>

<details>
<summary><b>A goal stopped with "QA still failing after 2 fix rounds"</b></summary>

Review the `bug` tasks, edit them or the plan if needed, then **Resume** or **Request changes**.

</details>

<details>
<summary><b>Desktop notifications don't show on macOS</b></summary>

Allow notifications for your terminal (or Script Editor) in System Settings → Notifications. Installing `terminal-notifier` (`brew install terminal-notifier`) lets clicks open Cox.

</details>

---

## ❓ FAQ

<details>
<summary><b>Does my code leave my machine?</b></summary>

Only what the model provider receives as part of normal agent requests (prompts, file contents bots read, tool results). Cox itself has no telemetry and runs entirely locally.

</details>

<details>
<summary><b>Can I use models other than Claude?</b></summary>

Not yet. The runtime is behind a `Provider` interface, so other providers can be added. See [Adding a provider](#-development).

</details>

<details>
<summary><b>Will bots push to my remote or merge PRs?</b></summary>

Not without you. `git push`, `gh pr merge` and others are in `alwaysAsk` by default and always need approval, even in `auto` mode. Bot personas also tell them never to push.

</details>

<details>
<summary><b>Can my team share the same bots?</b></summary>

Yes. Commit `.cox/` (except `runs/`, which is gitignored). Everyone gets the same bots, skills, settings and GitHub board config. Goals, tasks, personal schedules and settings overrides stay local, so you never fight over merge conflicts in the board. See [What's shared and what's yours](#whats-shared-and-whats-yours).

</details>

<details>
<summary><b>How much does it cost?</b></summary>

Cox is free. Model usage is billed by Anthropic through your Claude plan or API key. The UI shows cost per run, and budgets in `settings.json` let you cap spend.

</details>

---

## 🗺️ Roadmap

Goal: people can comfortably let their bots work unattended. Security comes first.

- [x] Team of bots, skills, live activity, approvals
- [x] Goal runner with plan approval and fix loops
- [x] In-app browser
- [x] GitHub Project board and hand-off
- [x] Desktop alerts, inbox
- [x] **P0 Foundation:** run ledger, audit log, settings page
- [x] **P1 Security:** security phase, scanner, dependency guard, risk score and gates, injection guard
- [x] Attachments in chat and goals
- [x] **P2 Review & isolation:** PR-style diffs with inline comments, worktrees, open PR
- [x] **P3 Control:** budgets, replay, goal templates, bot memory
- [x] **P4 Automation:** schedules, triggers, background mode, morning brief and digest, insights, remote approvals
- [x] **Context:** repo context map, module cards, impact analysis
- [x] **0.0.4:** proof of work and quality gates; Teams, Linear, Jira and PR review from a link; team packs and a skill registry; ask the codebase, docs and tour; shared team room; Sentry autopilot and design match; multiple providers and a learning loop; multi-repo workspaces; message queue, steering and usage-limit resume; parallel builders; appearance
- [x] **0.0.5:** BA mode (a second product for business analysts: stories, board, wiki, Asana); a full audit with about 90 fixes; PR reviews from any repo; `/cox-lite` and cox-factory 0.5.0; Node 22+
- [ ] Run it on your own server: headless start, Linux background service, Tailscale access
- [ ] Hosted relay with end-to-end encryption (stable URL, sign-in, replaces per-feature tunnels)
- [ ] Sandboxes per task (parallel builders, untrusted PR review) and a cloud runner for schedules and triggers

Details: [docs/roadmap.md](docs/roadmap.md) and [docs/platform-plan.md](docs/platform-plan.md). Cloud plan: [docs/specs/cloud-runner.md](docs/specs/cloud-runner.md).

---

## 🤝 Contributing

Contributions are welcome: bug reports, fixes, docs, skills and providers.

1. Read [CONTRIBUTING.md](CONTRIBUTING.md).
2. Follow the [Code of Conduct](CODE_OF_CONDUCT.md).
3. Sign off your commits (`git commit -s`).

Report security issues privately per [SECURITY.md](SECURITY.md).

---

## 📄 License

[MIT](LICENSE) © 2026 Kinley Rabgay

<div align="center">
<sub>Built with the <a href="https://docs.claude.com/en/api/agent-sdk/overview">Claude Agent SDK</a>, <a href="https://hono.dev">Hono</a>, <a href="https://nextjs.org">Next.js</a> and <a href="https://ui.shadcn.com">shadcn/ui</a>.</sub>
</div>
