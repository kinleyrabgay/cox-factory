# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.0.5] - 2026-12-09

Everything in 0.0.4 (BA mode, tagged but never published to npm), plus an audit of the whole codebase with about 90 fixes, PR reviews from any repo, and `/cox-lite`.

### Added

- **Review a PR from any repo.** `cox pr-review other-org/api#12` no longer refuses a PR outside this project or its workspace. It reviews it in a cached partial clone of that repo, by that repo's own blueprint, with its scripts locked like a fork's until `cox review rerun <id> --allow-scripts`. The CLI says so when the review starts.
- **`cox review cleanup --clones`** deletes those cached clones and reports the space freed. Posting a review now removes its PR checkout by itself.
- **cox-factory 0.5.0** ships inside Cox: the BA skills from 0.0.4, plan folders renamed to `.plans/`, `/cox-lite` (the short-cycle factory for small, clear work: one plan stop, the Lead builds, one review at the end, and every security pass `risk.mjs` asks for; it works as a follow-up when the branch has an open PR), factory runs that commit on your current branch and never create one, and guard and `risk.mjs` fixes.

### Changed

- **PR reviews use the rules on the repo's default branch** (usually `main`, where rule changes are merged), whatever branch the PR targets. The PR base is only a fallback. A PR that edits `.cox/blueprint` is still reviewed as a proposed rule change.
- **Node.js 22 or newer is required** (Node 20 is end of life, and the CLI uses Node's built-in WebSocket). `cox doctor` checks for it, and the TUI shows a connection error instead of sitting offline.
- `cox start` keeps the provider set in your config; `--provider` only overrides it when you pass it.
- `cox stop` checks the server is really running before stopping it, and removes a stale session file instead of signalling a process that may not be Cox.
- Upgraded `@hono/node-server` to 2.x and `hono`, which clears the known vulnerabilities in Cox's runtime dependencies.

### Fixed

- **Security gates.** A one-line `git add -A && git commit && git push` is now scanned before it runs (it used to see an empty staged diff). Commands hidden behind `&`, `$(…)`, backticks, `bash -c '…'`, `sudo -E`, `time` or `env` no longer skip the push and always-ask checks. A diff line starting with `++` is now scanned instead of being read as a file header. Untracked files with non-ASCII names are scanned.
- **Untrusted project files.** A committed `.cox/project.json` can no longer inject `git clone` options through its `remote` or write outside the project through its `path`.
- **Fork PR reviews stay locked.** A trusted review on the same reviewer bot no longer lifts the lock on a queued fork review. PR titles, authors and branch names are treated as untrusted text in the review prompt, a double click no longer posts a review twice, and a failed rules fetch no longer leaves the PR's own blueprint in place.
- **Local models** (OpenAI-compatible providers): a bad tool path returns an error to the model instead of failing the run, and a symlink inside the repo can no longer reach files outside it.
- **Autopilot** runs `npm test`-style scripts only when `package.json` is unchanged from the goal's base, so a bot can't change what an unattended test run executes. Timed-out tests and proof commands now kill their whole process tree.
- **Proof recordings** can't be sent off the app's own origin by a path like `/\evil.com`.
- **The server no longer crashes** when the daily context budget is spent during an automatic sync, or when a scheduled trigger or poll throws. Failed-goal triggers respect `maxRunsPerDay`, and `{title}` placeholders no longer mangle titles that contain `$&`.
- **Goals:** cancelling during the security scan no longer puts the goal back into an active state. The Changes tab shows files with non-ASCII names.
- **Data safety:** JSON state files are written atomically. A corrupt file is set aside as `<file>.corrupt-<time>` instead of being silently replaced, which used to wipe every todo after a crash. Saving a skill in Cox keeps its other frontmatter (`argument-hint`, `allowed-tools`), and one broken `SKILL.md` no longer hides the whole skill library. Your edits to `plan.md` are no longer overwritten when you ask the team for changes.
- **Remote access and team room:** turning a tunnel off while it is starting now really turns it off, and two quick starts no longer leak a `cloudflared` process. The Teams webhook rejects bodies over 64 KB before reading them.
- **Uploads:** a file named `meta.json` no longer overwrites its own metadata. Opening one dev server twice at once starts one preview proxy, not two.
- **CLI and TUI:** pasting multi-line text into a TUI prompt no longer submits it and runs the rest as hotkeys (bracketed paste). The terminal is restored on SIGTERM and SIGHUP. `$EDITOR` values with arguments (`code --wait`) work in every edit command. `cox goal watch` no longer drops events. The TUI activity selection stays on the same event as the list grows. `cox review edit` accepts `###` headings inside findings. Notifications keep `_` and `#` in file names and issue numbers. Option errors name the right flag, and `cox bot add --reports-to none` clears the manager as documented.
- **Web UI:** fixed a half-streamed reply staying on screen after a reconnect, an already-sent "Ask a bot" draft reappearing, a review whose Retry did nothing, and duplicate tasks on a fast double Enter. Also fixed stale results winning over newer ones (tracker filters, Insights periods), settings edits lost during a save, and spinners that never ended when a PR draft, Sentry projects or a GitHub card failed to load. Plus case-insensitive project search, todo text kept when adding fails, copy errors shown instead of thrown, and schedules refusing a negative budget.
- Removed comments that only restated the code or had gone stale.

## [0.0.4] - 2026-12-09

> ## 🎉 Big release: Cox for business analysts (BA mode)
>
> Cox now has a **second product for business analysts**, in the same app and the same install. A BA project has an AI **Business Analyst** and a **Story Reviewer**. They turn notes into user stories that are reviewed and ready to publish. They work across the **GitHub Projects board**, the **wiki**, **Asana** and the **team's capacity**, and they never write code.
>
> ```bash
> cox init --mode ba && cox start          # opens the BA UI at #/ba
> cox ba link <board-url> <wiki-url> <asana-url>
> ```
>
> Full guide: **[docs/BA-MODE.md](docs/BA-MODE.md)** covers setup, every page, a worked example, the AI tools, the architecture and troubleshooting. Dev projects are unchanged. Ships with **cox-factory 0.4.0**.

### Added: BA mode

- **BA projects.** `cox init --mode ba` / `cox start --mode ba` set up a project with its own `.cox/` for business analysis:
  - two bots, the Business Analyst and the Story Reviewer;
  - a story blueprint with `STORY-n` rules and a definition of ready, plus `PRODUCT.md` and `GLOSSARY.md`;
  - only the BA skills.

  No git is needed. `cox mode [dev|ba]` shows or switches a project's mode. The BA UI lives at `#/ba` in the same web app.
- **Projects and links.**
  - **Projects:** create, add, open and switch projects from the rail or with `cox ba project new|add|open|ls|rm`.
  - **Links:** Settings → Links (or `cox ba link|unlink|links`) holds the project's tools, detected from the URL: GitHub board, repos and wiki (any repo's wiki), Asana, Jira, Linear, Trello, Confluence, Notion, Google Drive, SharePoint, Figma, Miro, Slack, Teams, or any URL. A link's URL can be edited in place.
- **Stories.** Paste a note, an email or a transcript.
  - **Writing and review:** the analyst writes a requirements pack. The Story Reviewer checks every story against your rules, INVEST and the request (two rounds at most), and the analyst fixes what it finds.
  - **Publishing:** each story goes to the GitHub board (issue or draft) or into Asana, and publishing again updates the same cards (`cox ba publish|review|retry`).
  - **While it writes:** you can watch progress live, and a failed pack has **Run again**.
- **Board.** Full GitHub Projects editing for people, the CLI (`cox github new|edit|move|comment|convert|sub-issue|archive|rm|fields`) and the BA bots:
  - drafts and issues, every field type (with shadcn date and time pickers), drag and drop, assignees, labels and milestones;
  - comments with **@mentions** (repo people and everyone on the board), sub-issues, close and reopen, archive, remove, delete and bulk actions.
- **Team: who has work and who is free.**
  - **People and numbers:** the people are the board's assignees. Their numbers come from GitHub: in-progress cards on the board, plus open PRs, reviews waiting, open issues and activity in the last 14 days across the org.
  - **Load:** each person gets a Free, Light, Busy or Overloaded label, with the reasons.
  - **Views:** a **List** or **Grid** view.
  - **Assigning:** drag an unassigned card onto a person. Busy people need a confirmation.
- **Wiki.** The linked GitHub wikis: read, search across them, edit with a live preview (commit and push, with a rebase on conflict), and create and delete pages.
- **Asana.** The linked projects' tasks by section. Create, move, assign, comment, set due dates and mark done from the UI, `cox ba asana token|tasks|new|edit|comment` and the bots. The token is stored locally only.
- **AI across tools.**
  - **Tools:** the Business Analyst gets `github_board_*`, `wiki_*`, `asana_*` and `team_capacity` (only for tools that are linked).
  - **Playbooks:** the `ba-ops` skill covers board summaries, release notes from Done, updating the wiki from the board, syncing Asana, grooming, who should take a story, and sprint planning. The analyst shows a change before making it and never deletes.
  - **In the UI:** quick actions sit above the chat box. Board cards can be **handed off** to the analyst with an action: *Update the wiki*, *Write stories*, *Groom*, *Summarise*, *Release notes*, or *Mirror in Asana*.
- **Chat history.**
  - **After a restart:** the last conversation is restored instead of an empty chat.
  - **New chat** starts a fresh conversation.
  - **History** lists earlier ones. Open them read-only, delete one or a selection, or clear all; deleting removes them from the run logs.
- **Guide:** [docs/BA-MODE.md](docs/BA-MODE.md).

### Changed

- **Plan folders are now `.plans/`** (was `.plan/`): every goal's brief, plan, decisions, review and evidence. Goals that already have a `.plan/` folder keep using it; new goals use `.plans/`.
- **The GitHub board loads open work only** by default (for example 181 cards instead of 1,444, about 3 s instead of 40 s). Board settings → *Show closed cards* loads everything.
- **The board looks better** in both UIs:
  - **Cards** lead with the title, then one quiet meta line (type, repo, number, priority and label dots), the due date (red when overdue) and avatars.
  - **Columns** are full height with their own scrollbars.
  - **The card inspector** has one header, grouped properties, compact dates and folded long code blocks. In the BA UI it floats over the board.
- **Faster BA pages: cached, then refreshed.**
  - **On reload:** Team, Wiki and Asana show their last data at once and refresh in the background.
  - **Server caches:** Team (10 min), Asana projects (10 min) and tasks (2 min), and the wiki is listed from its local clone. **Refresh** always fetches fresh data.
  - **Team's first load:** it answers at once with the board's people and fills in the org-wide numbers, running three GitHub searches at a time.
- **Look and feel:**
  - Checkboxes have a visible border.
  - Skeleton loading states.
  - No wallpaper band behind the sidebar.
  - A centred, full-size logo when the sidebar is collapsed.
  - A roomier project switcher.
- A Business Analyst can still join a dev team (Discover and Accept steps), but no longer ships in the default dev team.
- **cox-factory 0.4.0** ships inside Cox: the BA skills (`discover`, `user-stories`, `story-review`, `process-map`, `gap-analysis`, `acceptance`, `ba-ops`), a cheaper bug-fix fast lane, re-reviews scoped to the fix, and per-agent eval costs.

### Fixed

- **PR reviews use the base branch's rules.** `cox pr-review` replaces the checkout's `.cox/blueprint` with the base branch's copy and puts those rules in the prompt, so a PR that loosens a rule is not judged by its own change (that change is reviewed as a proposed rule edit). Before, the rules came from your local checkout, whichever branch it was on.
- **`cox pr-review` works with older gh (e.g. 2.69).** It asked for `closingIssuesReferences`, which older gh rejects, and showed only the tail of gh's field list ("title updatedAt url"). It now asks again without that field, and a gh "Unknown JSON field" error says which field and to upgrade gh.
- **Rule checks are required in PR reviews.** Every blueprint rule's `check` command (e.g. `yarn check:arch` for ARCH-1/ARCH-2) is listed in the review prompt and must be run and quoted; a failing check is a blocker. Fork PRs list them as unverified instead.
- **Wiki pages with any GitHub file name open.** Pages whose file names use Unicode dashes or brackets could not be opened or edited. Two pulls of one wiki at once no longer fail on the git lock.
- **The BA chat fits the page.** The message box is always visible; New chat and History live in the panel header.
- A clash of `--project` options in `cox ba asana tasks` crashed every `cox` command; it is now `--asana-project`.

## [0.0.3] - 2026-12-09

### Added

- **PR reviews without the web UI.** `cox pr-review <pr>` waits for the review, prints it and asks **post / edit / no**. Edit opens the whole draft (verdict, summary, findings, notes) as one file in `$EDITOR`; delete a finding's block to drop it, add one under a `### [severity] path:line` heading. `cox review edit <id>` with no flags does the same. Usage is in the README and in `cox pr-review --help`.
- **`cox pr-review <pr> --post`** posts each review to GitHub as soon as it is ready, with no question asked. It posts what the review suggests (comment or request changes); an AI approval is posted as a comment unless you pass `--event approve`, because an approval can satisfy branch protection.
- **cox-factory 0.3.0** ships inside Cox:
  - **Risk is computed, not judged:** `risk.mjs` reads the diff and the blueprint's `security_paths` / `high_risk_paths` and decides whether a change gets the security pass and the adversary pass. Money, auth and data-loss changes can no longer skip them on an agent's say-so.
  - **Bug-fix fast lane:** small, confirmed fixes skip the scout, planner, builder and QA agents; the independent review always stays.
  - **Evals:** `scripts/eval.mjs` runs the same tasks through plain Claude Code and through `/cox-mode` and scores both against hidden tests plus your lint, types and architecture checks. Tasks can come from real commits in your own repo.
  - **Security checklists per stack** and named playbooks (`/cox-mode bug-fix …`).

### Changed

- **`cox review post` posts the verdict the review suggests** (it used to default to a plain comment). `--event` also accepts `request-changes.`, quotes and `REQUEST_CHANGES`.
- **Safer factory guard** for bots' tool calls: shell commands are parsed like bash, so flag order, `sudo`/`env`/`bash -c`/`eval` wrappers, `$(…)`, chained `cd` and heredocs no longer hide a command. Newly blocked: a bare `git push` on the base branch, `+refspec`/`-uf`/`--all`/`--mirror` pushes, `find -delete` outside the project, and secret files read, written or committed by any command.
- **Letter avatars:** bots show 1–3 letters (`TL`, `P`, `D`, `QA`, `R`, `SA`) in the web UI and the CLI. Templates use letters; emoji avatars from older setups show the bot's initials.

### Fixed

- **`cox pr-review` returned before the review was done** and printed it while still `preparing`, so findings only showed in the web UI.
- **Posting a PR review failed with a bare "Unprocessable Entity (HTTP 422)"** when you already had an unsubmitted review on that PR on GitHub (GitHub allows one at a time). Cox now adds its findings to your pending review and submits them together, so your own draft comments go out with it; the result says how many were yours. Any other GitHub error now shows GitHub's own reason instead of just the status.

## [0.0.2] - 2026-12-08

### Added

- **Todos**: notes to yourself for next time in a project. `cox todo add "…"`, `cox todo` to list, `done`, `undo`, `edit`, `rm`, `clear`, and `cox todo goal <n>` to hand one to the team as a goal. The same list, kept live, in the web UI's Inbox and in `cox ui` (Inbox → Your todos: `t` add, `space` tick, `E` edit, `G` goal, `X` delete). `cox start` and `cox ui` remind you of open ones. Personal: kept in `.cox/runs/todos.json` (not committed) and never shown to team-room members.
- **`cox pr-review <links…>`**: reviews one or more PRs the cox-factory way: against the project's blueprint rules (cited by id), `PRODUCT.md`, the PR's description and linked issues, and the code that depends on the change, with spec, quality and intent verdicts. Waits and prints each draft; nothing is posted until `cox review post`. Cox's PR reviews in the web UI use the same method.
- **More cox-factory skills**, installed and given to bots by role: `pr-review` (Reviewer), `investigate` (Planner), `triage`, `sentry-triage` and `teach-me` (Team Lead), `babysit-pr` (Developer).

### Changed

- **`cox ui` redesigned.** Tabs and live counts in a status bar, rounded panes with their titles in the border, painted colours that look the same on light and dark terminal themes (24-bit, or the nearest 256 colours). Goals show the stage pipeline (plan → approve → build → security → test → proof → report), the plan's readback and a task table. Team shows each bot's step log with kinds and results, tool approvals as cards you answer with `y`/`Y`/`n`, a message box at the bottom, `s` to steer and `x` to stop, and an activity sparkline for the last hour. The Inbox groups plans, questions, tool approvals and goals. `e` edits a goal's `plan.md` in `$EDITOR`; `v` shows the plan folder.
- **Flow view** (`4`): every bot live in its own pane, side by side, with a pane for what needs you.
- **Mouse** in `cox ui`: click tabs, list rows, key chips (`y allow`, `1`–`9` options, the hint bar) and the message box; the wheel scrolls the list or the detail pane. `COX_UI_MOUSE=off` turns it off.
- **Answer questions where they're asked**: a bot's question shows in Team and Flow with its options; `1`–`9` picks one, `r` or `i` answers in your own words.
- **Light theme**: `T` switches dark/light and remembers it (`~/.cox/ui.json`); `COX_UI_THEME` overrides.

### Fixed

- `cox ui` says to restart the server when the running Cox server is older than the UI, instead of "Unknown API route".
- `formatDuration` (`45s`, `3m`, `1h 20m`) is exported from the shared package and the web shim; built by the Cox team in an end-to-end factory run.

## [0.0.1] - 2026-12-08

First public release on npm as `@kinleyrabgay/coxswain`. Install with `npm i -g @kinleyrabgay/coxswain`, then run `cox start` in a repo. The sections after this one record the pre-release builds that led up to it.

### Added — cox-factory

- **`packages/cox-factory`**: the Cox software factory as a standalone Claude Code plugin, also published at [kinleyrabgay/cox-factory](https://github.com/kinleyrabgay/cox-factory). `/cox-mode` routes a task to one of 11 playbooks and runs it through scout, plan, tested slices, independent review, proof, security and PR. `/blueprint` drafts and maintains `.cox/blueprint/` (architecture, rules with ids, commands, proof surfaces, protected and generated paths) for any stack, with 8 stack presets. Ships 7 agents, a dependency-free guard hook and a `.claude/` installer.
- **Goals run on cox-factory.** Every bot reads the project's `.cox/blueprint/` (stack, commands, rules, protected and generated paths, mirror files, `ARCHITECTURE.md`, `PRODUCT.md`) and carries the factory rules for its role. `cox blueprint`, `cox blueprint init|lint|stacks` and `GET /api/blueprint`, `POST /api/blueprint/init`.
- **Plan folder per goal.** `.plan/<goal>-<slug>/` holds `brief.md`, `plan.md`, `decisions.md`, `review.md` and `evidence/`. Edit `plan.md` in the goal's new **Plan** tab or with `cox goal plan <id> --edit`: your edits win and are applied before the next step. The folder is committed in its own commit, apart from task checkpoints.
- **Intent kept to the end.** The Planner opens with a readback (What I heard, Done looks like…), QA logs `Intent: ✅/❌` per outcome, and the Team Lead's report opens with an intent verdict.
- **Factory skills by role.** `readback`, `plan`, `build-slice`, `debug`, `review`, `prove`, `security-pass` and `blueprint` are installed into `.cox/skills/` and given to bots by role; `cox skill sync` updates them and keeps your edits. They replace the `planning`, `code-review` and `security-review` starter skills.
- **Guard in the approval gate.** cox-factory's guard blocks `--no-verify`, force-push, pushes to the base branch, `rm -r` outside the goal's folder, secret files, key literals and edits to generated files, and asks before edits to protected paths. `COX_FACTORY=off` turns the factory layer off for a run.

### Added — Software factory from the terminal and Claude Code

- **`cox goal "…"`** hands work to the team from the terminal and follows it live: bot activity, status changes, and the decisions only you make (approve the plan, answer a question, allow a tool call) asked right there. Ctrl+C detaches; the goal keeps running. `--auto` approves the plan; `--pr`, `--draft` or `--merge` ship it when done; `--json` and exit codes (0 done, 1 failed, 2 needs you) make it scriptable. Also `cox goal list|show|watch|approve|changes|pr|merge|diff|pause|resume|cancel|cleanup|delete|templates`.
- **`cox inbox`** lists what's waiting on you across goals (plans, questions, tool approvals, goals to ship) with the command that answers each; `cox inbox answer|allow|deny`. **`cox stop`** stops the server.
- Every command finds the project from the folder you're in (any repo of a multi-repo project) and starts its server in the background when it isn't running.
- **Claude Code:** `cox mcp` serves the factory as MCP tools (start a goal, wait on it, approve, feedback, diff, ship, inbox). `cox claude setup` adds it to Claude Code; the `cox` plugin in this repo (`/plugin marketplace add kinleyrabgay/coxswain`) adds `/cox:goal`, `/cox:inbox`, `/cox:status`, `/cox:ship` and a skill.
- **CI:** `docs/ci/cox-goal.yml` runs a goal from a labelled issue or by hand and opens a draft PR. `COX_PERMISSION_MODE` (ask-all, ask-writes, auto) overrides the permission mode for a run.
- API: `GET /api/inbox`, `POST /api/inbox/questions/:id`, `POST /api/inbox/approvals/:id`, and `GET /api/feed?goal=` (live events as server-sent events). Owner-only.

### Added — The control room in the terminal

- **`cox ui`** (alias `cox tui`): full-screen terminal app with Inbox, Goals, Team (live chat with each bot), Tasks, Activity, Automation and Security, live over the WebSocket. Single-key actions for approving plans, allowing tool calls, answering questions, requesting changes, shipping, stopping bots, moving tasks, running schedules and resolving findings. No new dependencies.
- **`cox chat <bot> [message]`**: one-shot or live chat with a bot, streaming the reply; tool approvals and questions are asked inline; `--attach`, `--json`.
- **`cox bot`** now goes through the server: `list|show|add|edit|remove|reset`, `skill add|remove`, `memory show|set|keep|ignore`.
- **`cox task`**, **`cox schedule`** (natural-language times), **`cox trigger`**, **`cox brief`**.
- **`cox github`**, **`cox sentry`** (incl. autopilot), **`cox linear`**, **`cox jira`**: connect, browse, hand off; **`cox review`** for PR reviews (posting asks first or needs `--yes`).
- **`cox security`**, **`cox audit`**, **`cox ledger`**, **`cox insights`**, **`cox usage`**, **`cox proof`**, **`cox settings`**, **`cox integrations`**, **`cox config`**, **`cox models`**, **`cox info`**, **`cox alerts`**, **`cox engine`**, **`cox servers`** (MCP servers).
- Every command takes `--project` and `--json`; ids accept a unique prefix. Secrets come from stdin or a hidden prompt and are never printed.

### Changed

- **Renamed to Cox** (short for coxswain, who steers the crew). The command is `cox`, the npm package is `@kinleyrabgay/coxswain`, the repo is `kinleyrabgay/coxswain`, and project files live in `.cox/` (home folder `~/.cox`). Goal branches are `cox/<goal-id>`, environment variables are `COX_*`, and skills are addressed as `cox:<skill>`.
- Workspaces now hold projects. What was a multi-repo "workspace" is a **project** (`cox project create|add|remove|primary|list|show|map|move|delete`, `cox start --project <ws>/<name>`); `cox workspace create|list|show|delete` manage the workspaces that group them. Old configs move into the `default` workspace on first use, and `--workspace` / the old subcommands keep working with a note.
- **New app layout.** The page is an inset panel beside a quieter sidebar: the project switcher with search and All workspaces as icons, Inbox, Team, Work, Context and Automation, then Sources and Oversight that fold, with Bots and Skills folded by default. The header is a breadcrumb (project › page) with the page's actions on the right. Settings shows its sections in the sidebar, grouped (Workspace, Agents, Quality and safety, Personal, Connections), with Back to the app.
- **Projects travel with the code.** The primary repo now holds `.cox/project.json` (each repo by git remote and path relative to the primary), written whenever the project changes. On `cox start` in that repo, a teammate gets the project set up: sibling repos are found (or found anywhere by remote), missing ones can be cloned next to it, and later changes to the file (a repo added, the primary moved) are picked up on the next start. `cox project import [dir] [--clone]` does the same on demand.
- Home shows when a repo's map is behind its code (`map 12 commits behind`) or not built yet.
- **Home** is the first screen: a full-window picker (no sidebar) that lists every workspace's projects, each with its repos, their current branch and which one hosts the team, plus which project this window runs and which run elsewhere. Picking a project switches to it, starting its server in the background when it isn't running; the sidebar project switcher does the same instead of copying a command. Home stays in the sidebar to come back to.
- Settings → Workspace is now Settings → Projects: create a project in a workspace, see every workspace's projects, add workspaces. A repo can be in two projects (they're told they share its map).

## Pre-release 0.0.4 - 2026-10-23

Six platform milestones since 0.0.3 (proof, intake, packs, knowledge, autopilot, engine), the shared team room, multi-repo workspaces, and a chat and appearance pass. The chat, parallel-build and appearance work takes ideas from [PandaCode](https://github.com/aicodeking/pandacode), reimplemented for Cox (no code copied; notes in `docs/research/pandacode.md`).

### Added — Proof of work and quality gates

- New goal phase **Verify** (Plan → Review → Build → Security → Test → Verify → Report). QA writes a browser scenario once; the engine starts the app from the goal's folder, records it in headless Chrome and encodes a GIF, optionally with before/after screenshots from the starting commit.
- Quality checks: accessibility (new issues vs the base), performance (warn only), visual diff, and opt-in coverage and bundle size. Failing checks raise the risk score and pause at the quality gate; **Accept and continue** is audited.
- A broken scenario becomes a Bug task and another fix round. The PR body gets a Proof section; images go to the orphan `cox/proof` branch or stay local.
- Proof tab, Settings → Proof and Quality, a doctor check. Spec: `docs/specs/proof.md`.

### Added — Intake

- **Microsoft Teams** without an Azure bot: an HMAC-verified outgoing webhook in, Adaptive Cards out (plan ready, progress, PR, done/failed). Approvals are typed commands from allow-listed approvers, audited by name.
- **Linear** and **Jira Cloud** tracker pages with filters and hand-off, opt-in status sync, "issue moved to state" triggers and `Fixes KEY` in PRs.
- **PR review from a link:** the PR is checked out in its own worktree, the Reviewer drafts comments you edit in a diff viewer, and they're posted with `gh` only when you click. Fork PRs force approval for every shell command. Spec: `docs/specs/intake.md`.

### Added — Team packs and skill registry

- Built-in **Next.js SaaS** and **Flutter** packs (bots, skills, goal templates, sensitive paths) with stack detection; `cox init --pack` and `cox pack list|add|update|remove`. Updates three-way merge with your edits; conflicts keep your file.
- Skill registry: index registries (sha256-verified), skills.sh search, GitHub and file imports. Every skill is shown in full before install and nothing is ever executed; `cox skill install|update|validate|publish`. Spec: `docs/specs/packs.md`.

### Added — Knowledge

- **Ask the codebase:** a read-only bot answers from the context map with citations checked against the code, flags when it's unsure, and can turn an answer into a goal.
- Generated `docs/architecture.md` and `docs/decisions.md`, written section by section only on click, and an **onboarding tour** with progress per person. Spec: `docs/specs/knowledge.md`.

### Added — Shared team room

- Teammates join from their own browser to watch, approve and comment; this machine still runs everything. Roles owner / approver / viewer are enforced on the server for every request and message.
- Per-person signed, expiring links; local-network and Cloudflare-tunnel access are separate switches, off by default and after every restart. Presence, goal Discussion with @mentions, per-person notifications. Spec: `docs/specs/multiplayer.md`.

### Added — Autopilot and design match

- **Sentry incident autopilot:** a reproduce-first goal on new issues or spikes. Cox checks the test itself (fails on the starting commit, passes on the fix) and scores confidence; a PR opens on its own only when every switch, the score and the check allow it. Off by default. Spec: `docs/specs/autopilot.md`.
- **Implement a design:** a goal template with a Figma frame or an uploaded image; Verify renders the page at the frame size and scores it against the design, with a diff image and a design gate.

### Added — Engine

- **Multiple providers** (experimental): Codex, Gemini CLI and any OpenAI-compatible endpoint, per phase with a fallback chain and Claude as the last resort. A run falls back only if it failed before any tool call.
- **Learning loop:** goal outcomes, A/B experiments on a bot's skills or instructions, suggestions applied only on click, and read-only replay evals under a budget cap. Insights → Experiments. Spec: `docs/specs/engine.md`.

### Added — Multi-repo workspaces

- One team, one board and one map across several repos: `cox workspace create|add|remove|primary|list|show|map|delete` and `cox start --workspace`. Goals plan and build per repo with their own folders, branches, checkpoints and linked PRs.
- Security scans, the dependency guard, risk, publish gates and autopilot cover every repo a goal touched. Settings → Workspace, cross-repo links on the map, Sentry and MCP across repos. Spec: `docs/specs/workspaces.md`.

### Added — Chat

- **Message queue.** Messages sent while a bot is busy wait above the composer and go out in order when its run ends cleanly. Edit, reorder, remove or **Send now** each one. The queue is kept in `runs/queue.json`; after a failed or stopped run, a usage limit or a restart it pauses with the reason until you **Resume**.
- **Steering.** ⌘/Ctrl Enter while a bot works writes the message into the running turn without stopping it (Claude, through the SDK's streaming input). It shows in the thread where the run took it; one the run never took goes back to the front of the queue. Other providers queue it first in line.
- **Usage limit, then resume at reset.** A rejected plan limit holds the bot's queue with the reset time; **Resume at reset** continues on its own ("Continue where you left off."), **Continue now** goes right away. Reset times are never guessed.
- **Approval bar** above the composer: one line per request, **Approve all / Deny all** when several wait. Security-gated requests are left to their cards.
- **Folded turns.** Each turn's narration and tool calls fold behind "Worked for 2m 10s"; the answer, errors and the done line stay visible. While running it reads "Working · 12s" or "Waiting for approval · 12s".
- **Readable tool groups**: "Read 3 files · Ran 2 commands", "Running npm test"; each call opens to its raw input and output.
- **Changed files per run** under the reply, with a diff per file. Tracked from the bot's own write tools (before/after snapshots, never `git status`); a file changed by something else between the run's edits is left out rather than misattributed. Shell commands' writes aren't listed.
- **`@` file mentions** in the composer.
- **Find in thread** (⌘/Ctrl F), painted with the CSS Custom Highlight API; folded turns open while you search.

### Added — Parallel builders

- **Parallel builders.** With two or more developer bots, ready tasks whose `files` don't overlap build side by side in the goal's folder, each committed with the files its own run wrote (shell writes go in one shared batch commit). The remaining budget is split between them. Tasks without `files` and multi-repo workspace goals still build one at a time.

### Added — Appearance

- **Settings → Appearance** (personal, this browser): accent colour (presets or taken from the wallpaper, in OKLCH with clamped chroma), built-in gradient wallpapers or your own image with frosted-glass panels, a **Time of day** wallpaper that changes at 06:00, 12:00 and 18:00, and text size. The look is painted before first render, so nothing flashes. Reduced-transparency settings keep panels solid.

### Fixed

- Projects that aren't a multi-repo workspace no longer crash the UI on load (`GET /api/workspace` returned `{ ok: true }` instead of `null`).

## Pre-release 0.0.3 - 2026-10-20

A repo context map that bots read first, and a clear sharing model: the team shares the setup, everyone keeps their own work.

### Added — Repo context map

- Fact graph built by code (no AI) for TS/JS, Python, Go, Rust, Java/Kotlin, Dart, Ruby, PHP, Swift and C#: files, exports and signatures, resolved imports (incl. tsconfig paths and workspaces), routes and tests. Grouped into modules with stable ids. Full build well under a second; incremental after that.
- Module cards written by Haiku (~2¢ each): purpose, entry points, invariants, gotchas, how to change. Every claim cites `file:line`; claims citing missing code are dropped.
- `INDEX.md` (~1.5k tokens) goes early in every bot's prompt so it stays cached, plus read-only tools `context_overview`, `context_module`, `context_find`, `context_deps` and `context_impact`.
- Stale cards are served with a warning naming the changed files. After a goal finishes, touched modules get a decision line and a debounced sync runs; only cards whose public surface or much of their code changed are rewritten.
- Context page: module map with fresh / stale / no-card status, card inspector with citations and code peek, **Wrong?** to reject a claim (the next rewrite won't repeat it), **Rules bots must follow here** notes, editable decisions, **Impact** mode, **What bots see**, code search, ⌘K entries and "Ask a bot about this module".
- `cox context build|sync|status|export`; `init` builds the facts. `export` writes a marked block into CLAUDE.md / AGENTS.md.
- Settings → Context (on/off, auto-sync, card model, max cards per sync). Card costs appear in the ledger as "Repo context" and respect the daily budget.
- `.cox/context/` is committed and shared; the fact graph is a local cache in `runs/`. `.env`, keys and credential files are never indexed.

### Changed

- Goals and tasks now live in `.cox/runs/board.json` (local). The old committed `.cox/tasks/board.json` is moved automatically the first time a project opens; commit the deletion once. A broken old file is never moved, and if both exist the new one wins with a warning.
- New schedules and triggers are personal (`.cox/runs/`) by default. **Team** items are committed with an owner and only run on the owner's machine, so they never run once per teammate. 0.0.2 team items without an owner are adopted by the first person who opens them; teammates can **Run it here instead** to take one over.
- Settings and config changes can be saved for **Team** or **Just me**. Personal overrides go to `runs/settings.local.json` / `runs/config.local.json` and show a **Just for you · Reset** badge. Port and permission-mode changes from the UI are personal by default.

### Added — Sharing

- `cox init --private` (and `start --private`) keeps `.cox/` out of git for just you via `.git/info/exclude`; `cox share` switches back. `doctor` and Settings → Data show the mode.
- Unknown `/api/*` routes now return a JSON 404 instead of the web page.

### Fixed

- Inbox crashed ("spentUsd.toFixed") when the UI talked to an older server. The client now rejects non-JSON replies, optional top-bar widgets fail quietly, and the brief checks its data.
- This repo ignores its own `.cox/` dogfooding folder.

## Pre-release 0.0.2 - 2026-10-20

A redesign of the whole UI, Sentry and MCP integrations, and automation that lets the team work while you're away.

### Added

**Automation**

- Schedules that start a goal, message a bot or hand off GitHub cards / Sentry issues, once or repeating. Type the time in plain language in the goal box ("tomorrow at 9", "every weekday at 8:30"); Later on hand-offs; Schedule… in New goal.
- Triggers: when a new Sentry issue appears, a GitHub card moves to a column, or a goal fails, hand it to a bot, start a goal, message a bot or notify you. Limits per day, budget per run and quiet hours; stops after the plan by default.
- Automation page with schedules, triggers, run history and a Next-run pill in the top bar.
- Background mode on macOS (`cox daemon install|uninstall|status`, Settings → Runner); `cox start` reuses a running instance.
- "While you were away" brief in the Inbox and a daily Slack/Teams digest.

**Safe changes and PRs**

- Each goal works on its own branch in its own folder (outside the repo), with a commit per task and Revert task.
- Changes tab with unified/split diffs, inline review comments and Request changes.
- Open PR (adds "Closes #n" / "Fixes WEB-4X", tests and security summary), merge locally, clean up.
- Budgets per goal and per day, warning at 80% and pause at the cap.

**Integrations**

- Sentry page: issues with search, filters and sorting; issue detail with stack trace, breadcrumbs and tags; hand-off to any bot (the Team Lead starts a fix goal).
- MCP servers: Sentry presets (OAuth or token), custom servers, import from Claude Code, live status with Sign in / token / retry, and per-bot access. Bots get only these servers (`strictMcpConfig`); read-only MCP tools run without asking under ask-writes; MCP calls are audited.

**Team**

- Bot memory: bots suggest notes about the repo, you keep or ignore them.
- Goal templates: Bug fix, New endpoint, Refactor, Dependency upgrade.
- Approve from your phone over a temporary, approvals-only link with a QR code.
- Replay timeline per goal and an Insights page (results, spend, failure reasons).

**Interface**

- New design: teal brand, status tones, pill form fields, a shared component kit, and a new bot logo and favicon.
- Every view and selection has a link (`#/work/G-3/T-2`, `#/sentry/4507`); back/forward and refresh keep your place.
- ⌘K command palette for pages, bots, goals and commands.
- Inbox page for everything waiting on you, with A / D to approve or deny.
- One floating Inspector panel for bots, issues, cards and tasks.
- Approvals and bot questions are answered inline in the bot's chat.

### Changed

- Navigation: Board is now **GitHub**, Tasks is now **Work**; integrations (GitHub, Sentry, MCP servers, digests) live in Settings → Integrations.
- The UI opens on `http://localhost:<port>`; `127.0.0.1` redirects there so the in-app browser is the same site.
- Bot config saves automatically.
- Activity shows the newest tool call first.

### Fixed

- In-app browser: apps that check `location.hostname === 'localhost'` work, cross-origin API calls are forwarded with the app's own origin (CORS), and cookies and storage persist.
- Chat opens on the latest message and follows new ones; long bot-to-bot briefs are collapsed.
- Form fields are readable in light mode.
- The session token is never written to the background-mode log.

## Pre-release 0.0.1 - 2026-10-19

First internal build.

### Added

- Security Auditor bot and `security-review` skill.
- Security phase in goal runs (`securing`, between Build and Test), controlled by `settings.security.review` or per goal.
- Diff scanner for secrets and risky code, dependency guard with typosquat detection, and a findings store (open, approved, dismissed, fixed).
- Goal risk score (0–100) with low/medium/high levels; high-risk goals pause for approval before Test.
- Publish gate: commits, pushes and PRs wait while blocking findings are open.
- Prompt-injection guard: untrusted content is labeled, and instruction-like text is flagged.
- File attachments in chat and new goals: images, PDFs, text, and other files by path.
- Run ledger, append-only audit log, settings page, and Security and Audit pages in the UI.
- `security_finding` host tool and `/api/security/*`, `/api/uploads`, `/api/settings`, `/api/audit`, `/api/ledger` routes.

### Changed

- Setting a phase's model in `settings.json` replaces the stored choice instead of merging, so a phase can be reset.

### Included from the initial build

- `cox` CLI: `init`, `start`, `bot add|list`, `skill add|list`, `doctor`.
- Default team of five bots (Team Lead, Planner, Developer, QA, Reviewer) with personas.
- Built-in skills: `code-review`, `git-workflow`, `planning`, `repo-explore`, `testing`.
- Local web UI (Next.js + shadcn/ui) with live tool-call activity, per-bot chat and drag-and-drop skill assignment.
- Claude provider built on the Claude Agent SDK; `.cox/` loaded as a local Claude plugin.
- Goal runner: plan → review → build → test → report, with bounded fix rounds, pause and cancel.
- Shared task board with `delegate`, `task_list`, `task_create` and `task_update` tools.
- In-app browser preview with proxy, bridge script, bot cursor, element picker, console and take-control.
- GitHub Project (v2) board mirror through the `gh` CLI, with hand-off of cards to the Team Lead.
- Permission modes (`ask-writes`, `ask-all`, `auto`) and an `alwaysAsk` command list.
- Run ledger, append-only audit log, usage tracking and alerts.
- Server bound to `127.0.0.1` with a per-run access token.

[Unreleased]: https://github.com/kinleyrabgay/coxswain/compare/v0.0.4...HEAD
[0.0.4]: https://github.com/kinleyrabgay/coxswain/compare/v0.0.3...v0.0.4
[0.0.3]: https://github.com/kinleyrabgay/coxswain/compare/v0.0.2...v0.0.3
[0.0.2]: https://github.com/kinleyrabgay/coxswain/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/kinleyrabgay/coxswain/releases/tag/v0.0.1
