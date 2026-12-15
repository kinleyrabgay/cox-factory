# Changelog

All notable changes are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com), and the project uses [Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.10.0] - 2026-12-15

Faster runs with the same checks, and runs that survive an interruption.

### Added

- **The same code is never checked twice.** Lint, types, tests and build now run through `checks.mjs` (in the `mode` skill folder). It keeps each passing result with an id of the exact code it ran on, so a command that already passed on the same files is reported as `reused` instead of running again: the builder's run covers the Lead's check after the wave, and the run at verify covers the one before the PR. Change one file and it runs again. Failing results are never reused, nor results older than four hours; `--fresh` runs everything.
- **Quicker checks between build waves.** A blueprint can add `test_fast` (and `lint_fast`, `types_fast`, `build_fast`) under `commands`, with `{files}` standing for the changed files, for example `pnpm vitest related --run {files}`. The factory runs these between waves and leaves the build out; the full `lint`, `types`, `test` and `build` still run on the finished code before the PR. Without these keys the normal commands run, as before.
- **Resume a run that stopped.** After a rate limit, a crash or a closed terminal, `/cox:mode continue` goes on from where the run stopped. `resume.mjs` reads the plan folder and git and reports the stage, the wave and the tasks left; finished tasks are not built again, used review rounds still count, and files an interrupted builder left half-changed go to a fresh builder that reads them first. Works for `/cox:lite` and the bug-fix fast lane too. The session start note lists unfinished runs.

### Changed

- **Small, clear requests take the short cycle by themselves.** `/cox:mode` used to mention that `/cox:lite` would also fit and then run the full pipeline. It now routes to lite when the request is one area, about 12 files or fewer, with no new data model or contract and nothing in money, auth or data deletion, and says so in its first line. Say "full" for the whole pipeline. Anything unclear on those points still runs the full pipeline, and lite still hands work back when it turns out bigger.
- `plan.md`'s `Status:` line is kept current through the run (`approved`, `building`, `shipped`); resume reads it.

## [0.9.0] - 2026-12-15

Workspaces: one `/cox:mode` run can change several repos together.

### Added

- **Workspaces.** Open Claude Code in the folder that holds your repos (an API, an app, an admin panel; any number) and start `/cox:mode` there. The run scouts each repo that might be involved, writes one plan with a `## Contract` section saying exactly what crosses between repos, builds the provider's side of the contract first and reviews it at once, builds the rest at the same time, proves the consumers against the provider running from your working tree, and opens one PR per repo, linked to each other with the merge order. Only the repos a task touches take part; a task that needs one repo is the normal run. Guide: `docs/workspaces.md`.
- **One setup command for both.** `/cox:setup` in a folder that holds git repos sets up a workspace: it lists the repos, works out which calls which from the code, writes `.cox/workspace.json` after you confirm, and offers to set up each repo without a blueprint. In a repo it does what it always did. Run it again after cloning another repo and it shows only what changed.
- **A contract verdict.** In a run across repos the final review returns a fourth verdict next to spec, quality and intent: do both sides match the plan's contract, and does each consumer handle what the provider can now return?
- **Handoff files.** A repo marked `"mode": "read-only"` is never written to. Work it needs is written to `.plans/<slug>/handoff-<repo>.md`, complete enough to start a run from. The same file is written when you start inside one repo and the task needs a change in a sibling.
- **Honest proof across repos.** A test case that needs two repos passes only against the provider started from your working tree. When it cannot be started, the case is `manual-pending` and every PR says `Not proven end to end`, with what was missing.
- `workspace.mjs` (in the `mode` skill folder) prints the facts a run needs as JSON: the repos, their branch, whether they are clean, whether they have a blueprint, and the build order. `risk.mjs --repo <path>` reads the diff of one repo of a workspace.
- `scripts/lint.mjs <workspace folder>` checks `.cox/workspace.json` and the `.cox/` of every repo it lists.

### Changed

- **The guard hook follows the repo, not the folder you started in.** Pushing to a base branch, and edits to `protected` and `generated` paths, are checked against the branch and blueprint of the repo a command runs in (`cd`, `git -C`) or a file belongs to. In a single repo nothing changes.
- The guard asks before `rm -r` on a folder that is a git repo, and blocks deleting a `.git` folder anywhere in the project (it used to check only the top one).
- The session start note says when the folder is a workspace, belongs to one, or holds several repos that could become one.
- `/cox:lite` works in one repo: in a workspace folder it asks which, and hands work that crosses repos to `/cox:mode`. `/cox:tasks` lists the boards of every repo in the workspace in one list.

### Fixed

- Started in a folder above the repo, the guard read no branch and let a bare `git push` on the base branch through. It now reads the branch of the repo the command runs in.

## [0.8.0] - 2026-12-14

A faster `/cox:mode`: the same checks, run in a different order.

### Changed

- **Tasks that share no files build at the same time.** The plan has a new `## Waves` section; the builders of a wave (up to 3) run together on your branch, touch only their own files and leave the commits to the Lead, which runs every blueprint command after the wave and commits each task by path. Tasks that share files still run one after another.
- **QA, the final review, security and the adversaries run together** on the same frozen diff, with one fix wave for what they find and a re-check of only what the fixes touched. They used to run one after another.
- **One stop before code.** Open questions now come inside the plan, each already planned on a recommended answer, so you answer and approve in one reply. A rough idea still gets its readback first, and a question that would change the whole plan is still asked before planning.
- **Task reviews go where a late catch is costly:** the task that lands the data shape, tasks in `high_risk_paths` or `security_paths`, and tasks a builder flagged. Every other task is covered by the final review, which reviews every line of the branch and is split between two reviewers on a diff over about 600 lines.
- **Shorter fix loop:** 2 rounds, then 1 on a stronger model, then the finding is parked (was 3, then 2).
- The Lead writes the PR body; `cox-writer` starts only when the change needs doc edits.
- Builders get the scout's notes for their files in their brief and no longer scan the repo again. Within a task, each slice runs its own tests, lint and types; the whole suite runs once at the end of the task or wave.

### Added

- `.plans/<slug>/evidence/timing.txt`: the start and end of every stage, and a `Time:` line in the final reply.

## [0.7.1] - 2026-12-11

### Fixed

- Agent-team panes no longer stay open and idle after a run: the Lead shuts each teammate down once it has read the report, and shuts all of them down before its final reply (`/cox:mode`, `/cox:lite`, the bug-fix fast lane).

## [0.7.0] - 2026-12-10

Pick the model for each role, a small-model writer for PR text and docs, a tmux pane per worker, and cheaper small bug fixes.

### Added

- **Choose the model for each role.** A `models:` block in the blueprint sets the model per role (`scout`, `planner`, `builder`, `reviewer`, `qa`, `security`, `adversary`, `writer`): `opus`, `sonnet`, `haiku`, `inherit` or a full model id. The Lead passes it on every agent it starts, so it wins over the agent file and over `CLAUDE_CODE_SUBAGENT_MODEL`. `scripts/lint.mjs` rejects unknown roles and values.
- **`cox-writer`**, a small-model agent (haiku) that drafts the PR description and the docs a change needs from the plan, diff and evidence, in a new Docs stage before Ship. The Lead checks its claims against the evidence.
- **A pane per worker, when you want one.** With Claude Code's agent teams turned on (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`, `teammateMode: "auto"`), `/cox:mode` and `/cox:lite` name each agent (`builder-t1`, `reviewer-t1-r2`, `qa`) so it runs as a teammate in its own tmux or iTerm2 pane, at most 5 at a time. Without it, agents stay subagents as before. Setup and caveats: [troubleshooting](docs/troubleshooting.md#workers-dont-get-their-own-tmux-pane).

### Changed

- **Cheaper small bug fixes.** The bug-fix fast lane is chosen at the route line and reads nothing beyond its own section; its plan folder is just `plan.md` (written once, at ship) and `evidence/`; and a second review round runs only for a Critical finding or a spec or intent ❌, with Important fixes proven by a test or the re-run checks. Reproduce, confirmed cause, red test, checks, one independent review and every pass `risk.mjs` asks for all stay.
- The planner and builder now default to opus (were sonnet): planning is where intent is kept, and a weaker builder cost review rounds. Set `models.builder: sonnet` in the blueprint to go back. The fix loop's tier-up goes haiku → sonnet → opus.

### Fixed

- Docs: the Routing diagram in the architecture guide renders again (its code block was never closed, which also broke the Pipeline diagram).

## [0.6.1] - 2026-12-09

### Added

- `/ui-audit <figma link> [route] [states]`: audits a built screen against its Figma node. It reads the frame through Figma's MCP server (or `FIGMA_TOKEN`), renders the page in the browser at the frame's width and the blueprint's widths in every designed state, compares side by side and checks computed spacing, typography, colours, radius and tokens against Figma's values, the project's design-system rules and accessibility, then reports each mismatch with severity, screenshots and the `file:line` to fix. Read-only. The `ui` playbook's visual proof loop uses the same method, and `/setup` checks for the Figma connection.

### Changed

- Docs: the architecture guide covers both plugins, routing, working from the board and Sentry, QA and the UI audit, and the checks; the README, examples and installation guide cover the new skills and optional connections (Figma, boards, Sentry).

## [0.6.0] - 2026-12-09

Business-analysis skills move to their own plugin, `cox-ba`, so developer and BA work never mix. cox-factory gains `/tasks`, QA skills and a browser.

### Added

- `/setup`: sets up a repo in one step: checks the tools each person needs (git, `gh`, Sentry access, the browser), drafts `.cox/blueprint/` and `.cox/links.json` from the repo, and writes after you confirm. `--check` only reports what is missing.
- `scripts/lint.mjs`: checks `.cox/` without Claude (blueprint shape, rule ids and levels, protected and mirror paths, `links.json`, no tokens in `.cox/`). Plain Node, no dependencies, exit 1 on errors, so it runs in CI.
- `/tasks`: lists development tasks from the GitHub Projects board or issues named in `.cox/links.json` and starts the one you pick (build, prove, regression, test cases). Read-only until you pick.
- `/sentry-fix`: fixes one Sentry issue end to end: a failing test from the event's shape, the bug-fix flow on the current branch, fail → pass proof, `Fixes <id>` in the PR. Never resolves it in Sentry.
- QA skills: `/test-cases`, `/regression` and `/bug-report`.
- The Playwright MCP server, pinned in `.mcp.json`, so QA can drive a real browser. `cox-qa` may use its tools; without them it falls back to a throwaway Playwright script.
- `.cox/links.json`: the project's links (GitHub repo and board, Sentry, Linear, Jira). Links only, never tokens; each person signs in with their own tools.
- **Every skill follows the project's rules, even on its own.** Skills that read or change code start by loading the blueprint (`references/blueprint.md`, the same step `/cox-mode` runs); BA skills start from `.cox/ba/`. The validator fails a skill that doesn't.
- `/cox-mode` is the one entry point: besides its playbooks it hands setup, tasks, Sentry, test cases, regression, bug reports, PR review and teaching to the right skill.
- SessionStart hook: a few lines at start-up and after compaction (start with `/cox-mode`; is there a blueprint, or run `/setup`).
- `babysit-pr` final gate: the blueprint checks must pass on the PR merged with the latest base, not just on its own branch.
- `scripts/validate-plugin.mjs` (`npm run validate`): manifests, versions against the changelogs, strict skill and agent frontmatter, names, description length, links inside each plugin, hooks, README coverage, rule loading.
- CI on every PR (Ubuntu and macOS) and a release workflow on version tags; `SCOPE.md`, `RELEASING.md`, `docs/testing.md`, `hooks/README.md` and `AGENTS.md`.
- Argument hints on every skill, so typing `/cox-factory:plan` (or any other skill) shows what to pass after it, e.g. `[the confirmed brief, issue number/URL, or .plans/<slug>]`.

### Changed

- **Shorter commands: the plugin is now `cox`.** `/cox-factory:cox-mode` is `/cox:mode`, `/cox-factory:cox-lite` is `/cox:lite`, and every other skill is `/cox:<skill>`. Install it as `cox@cox-factory` (the repository and marketplace keep the name cox-factory). After a project install the commands are `/mode`, `/lite` and so on. Reinstall to switch: `/plugin uninstall cox-factory@cox-factory`, then `/plugin install cox@cox-factory`.
- `build-slice` is hidden from the `/` menu (an internal step); `setup`, `babysit-pr` and `sentry-fix` only run when you type them, since they write, push or open PRs.
- **This repository is the only home of Cox.** The old Cox app (server, web UI, bots, `cox` CLI, the `@kinleyrabgay/coxswain` npm package) was retired and its repository merged in here; everything runs inside Claude Code as cox-factory and cox-ba. The tests live here now (`npm run check`), and `scripts/publish.mjs` became `scripts/scan-private.mjs`: run it before every push so no home path or client name reaches this public repo.
- **BA skills moved to the `cox-ba` plugin** (`ba/` in this repo, same marketplace): `discover`, `user-stories`, `story-review`, `process-map`, `gap-analysis`, `acceptance`, `ba-ops` and the analyst agent (now `ba-analyst`). Install it with `/plugin install cox-ba@cox-factory`. cox-factory has no BA skills now.
- `ba-ops` works without the Cox app: the GitHub board through `gh project` and `gh issue`, the wiki through a git clone, Asana through its MCP server, team load from open assignments.
- `sentry-triage` starts by listing the Sentry issues (org and projects from `.cox/links.json`, filters for release, environment, level, new and frequent); pick one to fix with `/sentry-fix`, or several to triage. It also checks open PRs for each issue.
- Skills no longer refer to Cox app tools (`ask_human`, `task_create`, `security_finding`, `cox goal`…); everything runs in plain Claude Code.

## [0.5.0] - 2026-12-09

Business-analysis skills (BA mode, shipped with Cox 0.0.5), plan folders renamed to `.plans/`, and a round of guard and `risk.mjs` fixes.

### Added

- `story-review` (a ready / not-ready verdict per story against the project's STORY rules, INVEST and the request; never rewrites) and `ba-ops` (work across the GitHub board, wiki, Asana and team capacity: summaries, release notes, wiki updates, Asana sync, grooming, sprint planning).
- Business analyst skills: `discover` (requirements pack), `user-stories` (INVEST, splitting), `process-map` (as-is/to-be mermaid swimlanes), `gap-analysis` (MoSCoW gaps) and `acceptance` (UAT with a pass/fail verdict), and the `cox-analyst` agent. Cox runs them as the Discover and Accept steps of a goal.

### Changed

- **Plan folders are now `.plans/<slug>/`** (was `.plan/`), in every skill, agent and doc, `/cox-lite` included. `risk.mjs` and the evals leave both `.plans/` and an old `.plan/` out of the code count.

### Fixed

- **Guard bypasses closed.** `rm -rf ${HOME}` (braced variables), `timeout -s KILL 5 rm -rf /` (option values), `rm -rf ./*` at the project root, a `git push origin main` hidden after a heredoc inside `$(…)`, and `.env.development.local`-style files are now caught. `git checkout -f` and `git switch -f` / `--discard-changes` ask first, like `git checkout .`.
- **Guard false positives.** Commit messages, PR titles and bodies, grep/rg/sed/awk patterns and jq filters are no longer read as file paths, so `git commit -m "document .env setup"` and `jq '.key' file.json` are allowed. Real secret-file arguments and redirects stay blocked.
- **Blueprint lists** work without indented dashes, and globs support `{a,b}` (`src/**/*.{ts,tsx}`), in both the guard and `risk.mjs`. Before, such `protected`, `generated`, `security_paths` and `high_risk_paths` entries were silently ignored.
- **`risk.mjs`** sees new dotfiles (`.github/workflows/*`, `.env.*`) and delete-only changes (removing `src/auth/login.ts` now needs the security pass), works with `diff.noprefix` set, uses `origin/<base>` when the base branch isn't local, and fails loudly instead of reporting an empty, safe-looking diff when git fails.
- `scripts/install.mjs` stops with a clear message on an unparseable `settings.json` instead of replacing it. Evals see renamed files by their real paths, so a forbidden-path rename is no longer scored as a pass.
- `/cox-lite` uses the review skill's severity names (Critical / Important) and keeps `.agent-copy.md`, so your edits to its `plan.md` are detected like in `/cox-mode`.

## [0.4.1] - 2026-12-09

### Added

- **Follow-ups in `/cox-lite`.** On a branch with an open PR, lite says `cox-lite · follow-up on #<n>`, reads the plan folder of the run that built it, appends a `## Follow-up <n>` section (new ACs and test cases) to that `plan.md`, runs `risk.mjs` and the review on the new diff only (with the original plan as context), and pushes to the same PR with a `## Follow-up` note in its description. No new flag.

### Changed

- **Branches are the person's.** `/cox-mode`, `/cox-lite` and every agent commit on the branch the run started on, and never create, switch or delete branches or worktrees; run parallel work in worktrees you make. On the base branch the run asks once before its first commit. A branch that already has an open PR gets that PR updated, never a second one. The blueprint's `git.branch` template is gone.

## [0.4.0] - 2026-12-09

### Added

- **`/cox-lite`, the short cycle** for small, clear work (a modal and its wiring, a form field, a small endpoint). Same blueprint, laws and evidence as `/cox-mode`, but the Lead plans and builds itself: one plan stop (`--go` skips it), all blueprint checks in one call, one capture round for UI, and one reviewer at the end (`--rounds N`, default 1; later rounds see only the fix diff). Security and adversary passes still run whenever `risk.mjs` asks. It checks its own size first and asks to switch to `/cox-mode` for a second area, a new data model or API contract, or money, auth and data-loss code. `/cox-mode lite …` does the same.
- `risk.mjs` reports `lite` (≤ 12 files, ≤ 400 lines, no money/auth/data-loss code) next to `fastLane`, and prints its usage for `--help`.
- `pr-review` reviews a PR in another repository by cloning it and using that repository's own blueprint.
- Evals split each run's cost by agent ("Where the money went" in the report, `agents` in `results.json`), read from `claude -p --output-format stream-json`. Runs that wait on background agents are summed correctly.
- Evals save each run's raw event stream (`streams/<task>-<arm>-<run>.ndjson` in the results folder) for turn-by-turn profiling.
- `scripts/publish.mjs` (maintainers): syncs the package from Cox to the standalone repo in one step: committed files only, history kept, removed files removed, a scan that refuses to publish home paths or any string in `~/.config/cox-factory/deny`, then commit, tag `v<plugin version>` and push with `--push`. Dry run by default.

### Changed

- **Plan folders are now `.plans/<slug>/`** (was `.plan/`), in every skill, agent and doc. `risk.mjs` and the evals leave both `.plans/` and an old `.plan/` out of the code count.

- **Cheaper bug-fix fast lane**, from profiling a real run (43 Lead tool calls, a third of them overhead): the failing test's red output is saved to `evidence/red.txt` instead of being committed alone (pre-commit hooks reject red commits, and working around them cost 4 calls); all checks run in one call; lint debt in files the fix doesn't touch is noted, not investigated; test, fix and plan folder ship in one commit.
- **Re-reviews cover only the fix.** A fix-loop round's reviewer gets the previous report and that round's diff, not the whole branch again; Minor-only findings get no second round in the fast lane.
- A bug-fix test gets its own red commit only when the repo's hooks accept one (worker, build-slice, debug, bug-fix playbook).
- `pr-review` reads the rules from the repository's **default branch** (usually `main`, where rule changes are merged), whatever branch the PR targets, never from the current branch or the PR head; the PR base is the fallback. A PR that edits `.cox/blueprint` is reviewed as a proposed rule change.
- The feature playbook runs the security pass when `risk.mjs` says so, like every other playbook, instead of always.

### Fixed

- `pr-review` runs every rule's `check` command (once each) and quotes the result; a failing check is a blocker, and fork PRs list them as unverified.
- `risk.mjs` no longer counts lines in `.plan/`, Markdown, text and snapshot files toward the size limits, as its output always said. A long `plan.md` could push a small fix out of the fast lane.
- `node risk.mjs --help` printed git's manual page; it prints its own usage now.

## [0.3.0] - 2026-12-08

### Added

- Evals: `node scripts/eval.mjs` runs each task through plain Claude Code and through `/cox-mode` with the same words and scores both against hidden acceptance tests (pass rate, forbidden edits, scope creep, cost, time). Four starter tasks (bug fix, implied requirement, raw dump with a no-touch file, path-traversal trap); `--check-fixtures` proves every task fails at the start and passes with its reference fix.
- `security-pass` has checklists per stack (`stacks.md`): web front ends, Next.js, Angular, Node APIs, Python, Flutter and React Native.
- Name a playbook to skip routing: `/cox-mode bug-fix the export drops rows`.
- `skills/cox-mode/risk.mjs`: decides from the diff, not from judgement, whether a change needs the security pass and the adversary pass, and whether a bug fix fits the fast lane. Built-in risky paths and code patterns (auth, routes, uploads, dependencies, raw HTML, raw queries, money terms in added or removed lines) plus the blueprint's `security_paths` and `high_risk_paths`. A ruling may add a pass, never skip one.
- Bug-fix fast lane: a small fix with a confirmed cause skips the scout, planner, builder and QA agents; the independent review always stays.
- Evals score project checks (lint, types, architecture) separately from hidden tests, take hidden tests and reference fixes straight from commits in your own repo (`hidden.ref`, `solution.ref`, `overlay`), and time runs by the wall clock.

### Changed

- Guard hook parses shell commands like bash (quotes, `&&`/`||`/`;`/pipes, subshells, `$(…)` and backticks, heredocs, `bash -c`, `eval`, `sudo`/`env`/`xargs` wrappers, chained `cd`). It now blocks `rm` with flags in any order, a bare `git push` on the base branch (the branch is read from `.git`, worktrees included), `+refspec`, `-uf`, `--all`, `--mirror` and deleting the base, `find -delete` outside the project, secrets read by any command (`base64 .env`, `python -c "open('.env')"`, `curl -F f=@.env`), written by redirect or added to git, and `Grep` globs over secret files. Commit messages and heredoc bodies are no longer mistaken for flags or commands.
- `cox-mode` is shorter: delegation rules moved to `references/delegation.md`, read when the first agent starts.

### Fixed

- README version badge said 0.1.0.

## [0.2.0] - 2026-12-08

### Added

- `/readback`: dump a rough idea in your own words; the skill reads it back as a clear goal, the need behind it, what done looks like, constraints, what is out, its assumptions and up to 3 questions, and waits for confirmation before any work. The confirmed version is saved to `.plan/<slug>/brief.md` with your original words.
- `/cox-mode` runs a readback by itself when the request is a raw dump, at the Clarify step after the scout, so it adds no extra stop. Unattended runs log their reading as a ruling instead of waiting.

- Intent verdict: the final review now returns spec, quality **and intent** (does the result solve what `brief.md` says, for the person it names?). An intent ❌ is Critical and goes back to the person as one question: change the brief or the build. QA proves each "Done looks like" outcome the way a user meets it, and the PR's Why opens with the brief.
- Show it early: when a readback has a question a picture settles faster than words, it makes a throwaway prototype or sample output under `.plan/<slug>/evidence/prototype/` and asks "like this?".
- `.cox/blueprint/PRODUCT.md`: who the users are, what good looks like, the words you use, decisions made and things ruled out. `/blueprint init` drafts it; scout, readback and the final review read it.
- `docs/architecture.md`: diagrams of the components, the pipeline and the intent loop.
- `/pr-review <links…>`: reviews PRs against the project's blueprint, PRODUCT.md, the PR's description and linked issues and the code that depends on the change; spec, quality and intent verdicts; posts nothing until you say so.
- `/investigate`, `/triage`, `/sentry-triage`, `/babysit-pr` and `/teach-me` (any concept, taught at your level with your own code, with checks for understanding).
- Role skills `plan`, `build-slice`, `debug`, `review`, `prove` and `security-pass`: each role's method in one place. The agents load them (`Skill` tool), and Cox installs them for its bots by role.

### Changed

- Plans now live in a committed folder per goal: `.plan/<issue>-<slug>/` with `plan.md`, `decisions.md` (clarify answers, rulings, plan edits), `review.md` (review rounds) and `evidence/`. The PR carries the folder.
- The person can edit `plan.md` at any time. Before every stage, and before each builder starts, the factory compares it with `.agent-copy.md`, treats any difference as new instructions, logs a `Plan edit:` line and re-plans only what the edit touches. Edits override the factory's own rulings.
- `references/plan-template.md` is now `references/plan-folder.md`.

## [0.1.0] - 2026-12-08

First public release.

### Added

- `/cox-mode`: the factory entry point, with ten laws, a router, the default pipeline, the four stops and delegation rules.
- Worker contract (`worker.md`) that every subagent reads first, with a fixed report format.
- 11 playbooks: bug-fix, feature, wayfinder, ui, refactor, perf, quick, triage, babysit, autonomous, investigate.
- References: plan template, rulings ledger, evidence standard, capped review and fix loop, PR body.
- `/blueprint` with `init`, `lint`, `show` and `learn`, templates for `blueprint.yaml`, `ARCHITECTURE.md`, area docs and ADRs.
- Stack presets: angular, react, nextjs, react-native, flutter, node-api, python, generic.
- 7 agents: cox-scout, cox-planner, cox-builder, cox-reviewer, cox-qa, cox-security, cox-adversary.
- Guard hook (`hooks/guard.mjs`), dependency-free, reading `protected`, `generated` and `git.base` from the blueprint.
- `scripts/install.mjs` for project or global installs with short command names.
- Docs: installation, getting started, examples, writing a blueprint, troubleshooting.

[Unreleased]: https://github.com/kinleyrabgay/cox-factory/compare/v0.10.0...HEAD
[0.10.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/kinleyrabgay/cox-factory/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/kinleyrabgay/cox-factory/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.5.0...v0.6.0
[0.4.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/kinleyrabgay/cox-factory/releases/tag/v0.1.0
