<div align="center">

<img src="assets/cox-mark.svg" width="96" height="96" alt="Cox logo">

# cox-factory

**A software factory for coding agents. One command, one disciplined pipeline, merged-quality PRs.**

Type `/cox:mode <task>` in Claude Code. The factory routes the task to the right playbook, plans it against<br>
your project's architecture, builds it in tested slices, has a separate agent review it, proves it where users<br>
meet it, and opens a pull request. It works for any stack, because your **blueprint** says how your project is built.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d97757.svg)](docs/installation.md)
[![Version](https://img.shields.io/badge/version-0.10.0-0e9a9a.svg)](CHANGELOG.md)
[![Node](https://img.shields.io/badge/node-%3E%3D18-339933.svg?logo=node.js&logoColor=white)](https://nodejs.org)
[![Stacks](https://img.shields.io/badge/stacks-Angular%20%7C%20React%20%7C%20Next.js%20%7C%20Flutter%20%7C%20Node%20%7C%20Python-555.svg)](docs/blueprint.md)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Install](#-install) ·
[Quick start](#-quick-start) ·
[How it works](#%EF%B8%8F-how-it-works) ·
[Two speeds](#-two-speeds-mode-and-lite) ·
[Readback](#%EF%B8%8F-readback-say-it-your-way) ·
[Plan folder](#-the-plan-folder) ·
[Playbooks](#-playbooks) ·
[Blueprint](#-the-blueprint) ·
[Evals](#-evals) ·
[Docs](#-documentation) ·
[Contributing](CONTRIBUTING.md) ·
[Changelog](CHANGELOG.md)

</div>

---

## 💡 Why cox-factory?

Coding agents are fast, and fast without brakes produces slop: code that compiles, passes its own tests and still misses the point. cox-factory puts the brakes a good engineering team uses around every agent run:

- **The plan comes first.** Acceptance criteria, test seams and a test case for every criterion, before a line of code.
- **The builder never grades its own work.** A fresh reviewer sees only the brief, the report and the diff, and returns two verdicts: does it meet the spec, and does it follow your rules.
- **Evidence, not claims.** "Fixed" means the original repro now passes. "Done" means command output from this run. "Looks fine" means screenshots at every width.
- **It follows *your* architecture.** Rules with ids, example files to copy, the commands your team runs, the files nobody may touch, all in a blueprint you commit with the code.
- **It does not stall.** You are asked at most twice before code is written. After that it makes recorded decisions you can read and undo, and stops only for things that are truly yours to decide.

## ✨ Features

| | |
|---|---|
| 🎯 **Intent kept to the end** | `.cox/blueprint/PRODUCT.md` says who your users are; readback shows a quick prototype when a picture settles a question; QA proves every "done looks like" outcome; the final review has an **intent** verdict that blocks work which passes every test but misses the point. |
| 🗣️ **Readback** | Dump a rough idea in your own words. `/readback` repeats it back as a clear goal, the need behind it, what done looks like and the assumptions it made, and waits for your yes. `/cox:mode` does this by itself when your request is a raw dump. |
| ⚡ **Two speeds** | `/cox:mode` runs the full pipeline for features, unclear tickets and risky code. `/cox:lite` is the short cycle for small, clear work (a modal and its wiring): one plan stop, the Lead builds, one review, and the security passes `risk.mjs` asks for still run. Small, clear requests take the short cycle by themselves; say "full" for the whole pipeline. |
| ♻️ **No proof paid for twice** | Lint, types, tests and build run through `checks.mjs`, which remembers what passed on exactly which code. The same code is never checked twice; one changed file and it runs again. Between build waves it can run only the tests related to the change (`test_fast`); the full suite always runs before the PR. |
| ⏯️ **Runs you can resume** | A rate limit, a crash or a closed terminal doesn't cost the run. `/cox:mode continue` reads the plan folder and git and goes on from the wave it stopped in. |
| 🚪 **One entry point** | `/cox:mode <anything>`: a build goes to a playbook; a request for setup, tasks, Sentry, test cases, a regression run, a bug report, a UI audit, a PR review or teaching goes to that skill. |
| 🧠 **A model per role** | Big models where judgement matters (scout, planner, builder, reviewer, security, adversary), sonnet for QA, haiku for the `cox-writer` that writes the doc changes. Change any of them with `models:` in your blueprint. See [Agents](#-agents). |
| 🪟 **A pane per worker** | Turn on Claude Code agent teams and each agent opens in its own tmux or iTerm2 pane. See [troubleshooting](docs/troubleshooting.md#workers-dont-get-their-own-tmux-pane). |
| 🧭 **11 playbooks** | bug-fix, feature, wayfinder, ui, refactor, perf, quick, triage, babysit, autonomous, investigate. Picked from your words. |
| 📐 **Blueprint** | `.cox/blueprint/` holds your architecture, rules, commands and proof surfaces. `/cox:setup` drafts it from your repo, and **every skill loads it first**, even when you call one on its own. |
| 🧩 **8 stack presets** | Angular, React, Next.js, React Native, Flutter, Node API, Python, generic. Sensible defaults before you write a blueprint. |
| 🤖 **8 focused agents** | scout, planner, builder, reviewer, QA, security, adversary, writer. Each gets only the context it needs. |
| 📋 **Work from your tools** | `/cox:tasks` lists your GitHub board or issues and starts the one you pick; `/cox:sentry-triage` lists production errors and `/cox:sentry-fix` fixes one with a failing test first. Links live in `.cox/links.json`, never tokens. |
| 🎨 **UI audit against Figma** | `/cox:ui-audit <figma link>` renders the built screen in a real browser at the frame's width and your breakpoints, compares it side by side, checks spacing, type, colour and tokens against Figma's own values, and reports each mismatch with the `file:line` to fix. |
| 🔁 **Capped review loop** | Up to 2 fix rounds, then one on a stronger model, then the finding is parked with a written reason. Reviews remember earlier rounds. |
| 🗃️ **Several repos, one run** | Open Claude Code in the folder that holds your API, app and admin repos, run `/cox:setup` once, and `/cox:mode` changes them together: one plan with the contract between them, the provider built first, the app proven against the API running from your working tree, one PR per repo with the merge order. Any number of repos; one repo works as before. See [Workspaces](docs/workspaces.md). |
| 🏎️ **Parallel where it is safe** | Tasks that share no files build at the same time, and QA, the final review, security and the adversaries all check the same frozen diff together, with one fix wave for what they find. |
| 🧪 **Proof on real surfaces** | A real browser (the plugin ships the Playwright MCP server) at your breakpoints, emulator and golden tests, real HTTP calls or CLI runs, as your blueprint says. QA skills for test cases, regression runs and bug reports. |
| 📂 **Editable plan folder** | Each goal gets `.plans/<issue>-<slug>/` with `plan.md`, `decisions.md`, `review.md` and `evidence/`, committed with the PR. Edit `plan.md` any time: the factory picks up your changes before every step, and your edits win. |
| 📒 **Rulings ledger** | Every decision the run makes on its own is written down with its reason and its cost if wrong. |
| 🛡️ **Guard hook** | Parses every shell command the way bash would (quotes, `&&`, pipes, `$(…)`, `bash -c`, `sudo`, heredocs) and blocks `--no-verify`, every form of force-push, pushes to the base branch (a bare `git push` included), recursive deletes outside the repo, secrets read, written or committed by any command, key literals and edits to generated files. Asks before protected files. Zero dependencies. A seatbelt against mistakes, not a sandbox: it can't see inside a script the agent writes and then runs. |
| 👥 **BA plugin, kept apart** | Business analysts install `cox-ba`: discovery, user stories, story review, process maps, gap analysis, acceptance and board/wiki/Asana work. It never mixes with the developer skills. |
| ✅ **Checked, not hoped** | A validator checks both plugins on every PR (frontmatter, links, versions, that every skill loads the project's rules), plus hook tests and a private-string scan; `scripts/lint.mjs` checks your repo's `.cox/` in CI. |
| 📏 **Evals** | `node scripts/eval.mjs` runs the same tasks through plain Claude Code and through `/cox:mode` and scores both against hidden acceptance tests. See [Evals](#-evals). |

## 📦 Install

Requires [Claude Code](https://code.claude.com) and Git. Node.js 22+ for the browser checks and the scripts; the [GitHub CLI](https://cli.github.com) for boards and PRs.

**As a plugin.** Inside Claude Code:

```
/plugin marketplace add kinleyrabgay/cox-factory
/plugin install cox@cox-factory
```

Every command starts with `/cox:` (`/cox:setup`, `/cox:mode`, `/cox:tasks`…). Update later with `/plugin marketplace update cox-factory`, then restart Claude Code.

**Into a project, for the short names** `/mode`, `/lite`, `/readback` and `/blueprint`. In your terminal:

```bash
git clone https://github.com/kinleyrabgay/cox-factory ~/.cox-factory
cd path/to/your-project
node ~/.cox-factory/scripts/install.mjs
```

**Business analysts** install the separate `cox-ba` plugin from the same marketplace: `/plugin install cox-ba@cox-factory`. It has no developer skills, and cox-factory has no BA skills. See [ba/README.md](ba/README.md).

Restart Claude Code after either one. Team-wide setup, updating and removing: **[docs/installation.md](docs/installation.md)**.

## 🚀 Quick start

```
/cox:setup                                        # once per repo: checks your tools, drafts .cox/blueprint/ and .cox/links.json, asks you to confirm
                                                  # in a folder that holds several repos: sets up a workspace, so one run can change them together
/cox:readback so basically users keep asking for … # a rough idea: it reads it back and confirms before any work
/cox:mode #812                                    # a GitHub issue
/cox:mode fix sentry SHOP-4411                    # an error report
/cox:mode invoice list takes 4s, get it under 1s  # a measured problem
/cox:lite add a confirm modal before deleting a filter   # small and clear: the short cycle
/cox:mode how does token refresh work?            # a question, read-only
```

Work that crosses repos (an API and its app)? Start from the folder that holds them: **[docs/workspaces.md](docs/workspaces.md)**.

Commit `.cox/blueprint/` so your team and every agent share the same rules. A full first run, with what you will see at each step: **[docs/getting-started.md](docs/getting-started.md)**.

## ⚙️ How it works

```
 /cox:mode <task>
       │
       ▼
   Route ──► Scout ──► [⛔ readback, for a rough idea] ──► Plan + test cases + questions ──► ⛔ Approve
                                                                                    │
       ┌────────────────────────────────────────────────────────────────────────────┘
       ▼
   Build, wave by wave: tasks that share no files run together (test → code → checks)
       │        └─► early review of the risky tasks (data shape, money, auth) ─► fix loop, max 3 rounds
       ▼
   Verify, all at once on the same diff:
   proof on real surfaces · final review (spec ✔ quality ✔ intent ✔) · security · [interrogate if high risk]
       │
       ▼
   One fix wave ──► re-check what it touched ──► PR ──► 👤 you merge
```

Diagrams of the components, the full pipeline and the intent loop: **[docs/architecture.md](docs/architecture.md)**.

⛔ marks the planned stops before code: one, the plan (its open questions come with a recommended answer each, so you answer and approve in one reply), plus a readback first when the request is a rough idea. After plan approval the run stops for just four things:

1. An irreversible or destructive action.
2. A security-sensitive action.
3. A side effect outside the working copy: pushing to a shared branch, merging, deploying, messaging someone.
4. A plan so broken that every way forward is a guess.

Everything else becomes a ruling in `.plans/<slug>/decisions.md`:

```
Ruling: rows with a blank SKU are reported, not imported — AC3 is silent — cost if wrong: one small follow-up
```

## ⚡ Two speeds: mode and lite

Not every task needs a scout, a planner and a builder per task. `/cox:lite` keeps the parts that catch real problems and drops the hand-offs:

| | `/cox:mode` | `/cox:lite` |
|---|---|---|
| For | features, unclear tickets, risky or cross-area work | small, clear work in one area (~12 files or fewer) |
| Stops before code | one: the plan, with its questions (a rough idea gets a readback first) | one short plan (`--go`: none) |
| Who builds | a fresh builder agent per task, tasks that share no files at the same time | the Lead |
| Review | the risky tasks early + the whole branch at the end, up to 3 rounds | one reviewer at the end, `--rounds N` (default 1) |
| UI proof | up to 3 rounds × widths × themes | one capture round |
| Security / adversary | when `risk.mjs` says so | when `risk.mjs` says so, **never skipped** |
| Typical time | ~20 min for a small UI feature | roughly a third to a half of that (estimate) |

```
/cox:lite add a confirm modal before deleting a saved filter
/cox:lite --go --rounds 2 #912          # no plan stop, up to 2 review rounds
/cox:mode lite add a tooltip to the price column   # same thing, from /cox:mode
```

**Follow-ups.** After a `/cox:mode` feature, fixes go through `/cox:lite` on the same branch. When the branch has an open PR, lite says `cox:lite · follow-up on #930`, reads that run's plan, appends a `## Follow-up` section to it, reviews only the new diff and pushes to the same PR.

**Your branches.** Both modes work on the branch you run them from and never create or switch one. For parallel work, make a worktree per task (`git worktree add ../app-912 -b feat/912`) and run the factory in each.

**Small bugs take the fast lane.** A bug with a clear symptom in one area runs as `bug-fix · fast lane`: no scout, planner, builder or QA agents, and no plan stop. Repro, a `Confirmed` root cause, the failing test first, your checks, one independent review and every pass `risk.mjs` asks for still run. The plan folder is just `plan.md` and `evidence/`, and a second review round runs only for a Critical finding or a spec or intent ❌. An unconfirmed cause, a fix that spreads, or money, auth or data-loss code sends it back to the full pipeline.

**You don't have to pick.** `/cox:mode` sends a request to the short cycle when it is one area, about 12 files or fewer, with no new data model or contract and nothing in money, auth or data deletion, and says so in its first line. Say "full" to get the whole pipeline. Anything it is unsure about runs the full pipeline.

Lite checks its own size before it starts: more than one area, a new data model or API contract, or money, auth or data-loss code, and it asks to switch to `/cox:mode`. After the build, `risk.mjs` reports `lite: false` when the diff outgrew it.

### The ten rules every run follows

1. Goal first. 2. Evidence before claims. 3. Name the data shape before logic. 4. Smallest change the evidence justifies. 5. Follow the blueprint; write down every deviation. 6. Tests at agreed seams, red before green, one slice at a time. 7. The builder never reviews its own work. 8. Rulings, not stalls. 9. Every loop has a cap. 10. Lessons become structure.

## 🗣️ Readback: say it your way

You don't have to write a perfect ticket. Dump the idea the way you'd say it to a colleague, and the factory reads it back before doing anything:

```
/readback the sales guys export orders to excel every monday and fix the dates by hand,
maybe email it?? dont touch the old export button, finance uses it
```

```
What I heard      Sales wants a weekly orders export they can use as-is.
Why               Someone fixes date formats by hand every Monday. (guess: ISO vs DD.MM.YYYY)
Done looks like   Last week's orders download with the right dates · opens in Excel, no fixes
Constraints       The existing export button stays as it is
Not included      Emailing it (you weren't sure; easy next step)
I'm assuming      "Last week" = Monday to Sunday · same columns as today
Questions         1. Date format? [recommended: DD.MM.YYYY]
Next              /cox:mode feature, about 2 tasks
Is that right?
```

Say `yes` or correct it. Nothing is built until you confirm. The confirmed version is saved to `.plans/<slug>/brief.md` with your original words.

You can also skip `/readback`: when you give `/cox:mode` a raw dump instead of an issue or an error, it does the readback by itself before planning. Full example: [docs/examples.md](docs/examples.md#a-rough-idea).

## 📂 The plan folder

Every goal gets a folder at the repo root, committed with its PR, so the reasoning travels with the code:

```
.plans/840-bulk-price-import/
├── brief.md        the confirmed readback, with your original words
├── plan.md         goal, acceptance criteria, phases, test cases: edit it any time
├── decisions.md    your answers to the plan's questions, rulings, and every edit you made
├── review.md       review rounds, newest last
└── evidence/       screenshots, logs and timings the PR links to
```

**Your edits win.** Change an acceptance criterion, delete a phase or add a note in `plan.md`, before approving or mid-build. Before every step the factory checks for your edits, applies them, and logs what it did:

```
Plan edit: AC2 now 10,000 rows (was 5,000) — reopened task 1 and TC9; parser streams instead of loading the file
```

Add `.plans/**/.agent-copy.md` to `.gitignore`: it is the factory's private copy of `plan.md`, used to spot your edits.

## 🧭 Playbooks

`/cox:mode` picks one from your words. To choose yourself, start with its name: `/cox:mode bug-fix the export drops rows`.

| Playbook | For | Done means |
|---|---|---|
| **bug-fix** | defects, crashes, regressions | a repro that fails before the fix and passes after, on the same surface |
| **feature** | new behavior, 1–5 tasks | every acceptance criterion proven by a test case written before the code |
| **wayfinder** | foggy ideas, 6+ tasks | a decisions doc, a spec, and tickets grouped into dependency waves |
| **ui** | screens from a design | screenshots match at every width or device, in every theme |
| **refactor** | same behavior, new structure | characterization tests stay green; the old API is deleted |
| **perf** | measured slowness | before/after numbers with the same method |
| **quick** | one obvious file | your blueprint checks pass |
| **triage** | batches of reports | verified, deduplicated, classified tickets |
| **babysit** | PRs to merge-ready | CI green, review threads resolved |
| **autonomous** | long unattended runs | a written exit condition holds |
| **investigate** | read-only questions | an answer with `file:line` traces and probe runs |

What to type for each, with sample output: **[docs/examples.md](docs/examples.md)**.

## 📐 The blueprint

The factory is the same for every project. The blueprint is what makes it build *yours*.

```
.cox/blueprint/
├── blueprint.yaml    # stack, commands, rules with ids, proof surfaces, protected and generated paths, files to copy
├── ARCHITECTURE.md   # layers, data flow, how to add a feature
├── areas/*.md        # loaded only when a task touches their paths
└── adr/*.md          # decisions and why
```

```yaml
stack: react
commands: { lint: pnpm lint, test: pnpm test, build: pnpm build, dev: pnpm dev }
surfaces:
  ui: { kind: browser, url: "http://localhost:5173", widths: [375, 768, 1440] }
rules:
  - { id: ARCH-1, level: block, rule: "Components never fetch data; they use hooks from features/<name>/api." }
protected: [package.json, ".github/**"]
generated: ["src/gql/**"]
mirror:
  feature: src/features/invoices
```

Every review finding cites a rule id. A rule with a `check` command is enforced by a tool instead of a prompt. `/blueprint learn` turns findings that keep coming back into new rules.

How to write one, with Angular, Next.js, Flutter and Node examples: **[docs/blueprint.md](docs/blueprint.md)**.

## 🧰 Role skills

Each role's method is a skill, so there is one copy of it. The agents below load them, `/cox:mode` and `/cox:lite` use them, and you can call them yourself.

| Skill | Method | Used by |
|---|---|---|
| `plan` | Brief → goal, ACs, test seams, phases, a test case for every AC | `cox-planner` |
| `build-slice` | Failing test at a seam → minimum code → blueprint commands, with evidence | `cox-builder` (hidden from the `/` menu: an internal step) |
| `debug` | Reproduce, narrow with evidence, confirm the cause, then a failing test and the smallest fix | bug fixes, `/cox:sentry-fix` |
| `review` | Spec, quality (rule ids) and intent verdicts, re-review first | `cox-reviewer`, `/cox:lite` |
| `prove` | Checks and test cases on the real surfaces, intent check, evidence | `cox-qa` |
| `security-pass` | Only exploitable issues the diff adds, each with an exploit path; checklists per stack (web, Node, Python, mobile) | `cox-security` |

### QA skills

For testing work. None of them fix product code.

| Skill | What it does |
|---|---|
| `/test-cases` | Writes test cases from an issue, a story or a plan: every criterion covered, unhappy paths, boundaries and permissions, each with steps, data, expected result and surface. |
| `/regression` | Finds what a change could break, runs the checks, walks the critical flows on the real surfaces, explores around the change, and reports pass, fail or risk per flow with evidence. |
| `/ui-audit <figma link> [route]` | Audits a built screen against its Figma node: renders it at the frame's width and your breakpoints, in every designed state; compares side by side and checks spacing, typography, colours, radius and tokens against Figma's values, your design-system rules and accessibility. Reports each mismatch with severity, screenshots and the `file:line` to fix. Needs Figma's MCP server (or `FIGMA_TOKEN`). |
| `/bug-report` | Reproduces a bug and writes a report a developer can act on without asking: steps, expected vs actual, evidence, severity, suspected area, fix criteria. Files an issue only when you say so. |

The plugin ships the [Playwright MCP server](https://github.com/microsoft/playwright-mcp) (pinned in `.mcp.json`), so `/prove`, `/regression`, `/ui-audit` and `/bug-report` can drive a real browser. For `/ui-audit`, add Figma's MCP server once: `claude mcp add --transport http figma https://mcp.figma.com/mcp`.

### Skills for everyday work

| Skill | What it does |
|---|---|
| `/pr-review <links…>` | Reviews pull requests against **your** blueprint rules (by id), `PRODUCT.md`, the PR's description and linked issues, and the code that depends on the change. Spec, quality and intent verdicts, inline comments, checks it ran. Posts nothing until you say so. |
| `/setup` | Once per repo: checks the tools each person needs (git, `gh`, Sentry, Figma, the browser), drafts `.cox/blueprint/` and `.cox/links.json` from the repo, and writes after you confirm. In a folder that holds several repos it sets up a [workspace](docs/workspaces.md) instead: `.cox/workspace.json`, then each repo. `--check` only reports. |
| `/tasks` | Lists development tasks from the GitHub board or issues in `.cox/links.json` (by status, label or `@me`) and starts the one you pick: build, prove, regression or test cases. Read-only until you pick. |
| `/investigate` | Answers "how / why / where" about the codebase with `file:line`, history and something it ran. No edits. |
| `/triage` | Turns bug reports and issues into deduped, verified tickets with repro, evidence and ACs. |
| `/sentry-fix <id>` | Fixes one Sentry issue: maps the stack trace to your code, reproduces it with a failing test (made-up data, never production data), fixes it through the bug-fix flow and proves fail → pass. PR says `Fixes <id>`. Never resolves it in Sentry. |
| `/sentry-triage` | Lists the unresolved Sentry issues in `.cox/links.json` (by release, environment, level, new or frequent) with users affected and the code location. Pick one and it goes to `/sentry-fix`; pick several or `all` and it groups, ranks and reproduces them. Never changes anything in Sentry. |
| `/babysit-pr` | Drives your PRs to merge-ready: CI green, threads answered, up to date. Never merges unless told. |
| `/teach-me` | Teaches any concept at your level, with examples from your own code, one step and one check at a time, until you can explain it back. |

In Claude Code they are `/cox:plan`, `/cox:ui-audit` and so on (`/plan`, `/ui-audit` after a project install).

## 🤖 Agents

| Agent | Job |
|---|---|
| `cox-scout` | Read-only brief: areas, files to copy, data gaps, rules in play, open questions |
| `cox-planner` | The plan folder: goal, acceptance criteria, test seams, phases, test cases, open questions, and which tasks can build at the same time |
| `cox-builder` | One task, test first, following the blueprint's example files |
| `cox-reviewer` | Spec, quality and (final review) intent verdicts with rule ids; checks earlier findings first on re-review |
| `cox-qa` | Proof on the blueprint's surfaces; finds acceptance criteria without tests |
| `cox-security` | Only exploitable issues the diff introduces |
| `cox-adversary` | Tries to break high-risk changes; keeps only findings a run proves |
| `cox-writer` | The docs the change needs, from the plan, diff and evidence; claims nothing the files don't show. Starts only when docs change |

**Models per role.** Each agent runs on the model its role needs: opus for scout, planner, builder, reviewer, security and adversary; sonnet for QA; haiku for the writer. Change any of them in the blueprint, and the factory passes it on every agent it starts:

```yaml
models:
  planner: opus    # where intent is kept or lost
  builder: sonnet  # a cheaper builder for a simple codebase
  writer: haiku    # PR body and docs
```

Roles: `scout`, `planner`, `builder`, `reviewer`, `qa`, `security`, `adversary`, `writer`. Values: `opus`, `sonnet`, `haiku`, `inherit` (the Lead's model) or a full model id. `scripts/lint.mjs` rejects unknown roles and values.

## 📏 Evals

The claims above are testable, so test them. The eval runs each task through plain Claude Code (**baseline**) and through `/cox:mode` (**factory**) with the same words, then scores both against hidden acceptance tests neither run saw: did it fix the cause, keep the callers working, leave the forbidden file alone, refuse the path traversal?

```bash
node scripts/eval.mjs --check-fixtures          # free: every task fails at the start and passes with its reference fix
node scripts/eval.mjs --runs 3 --model sonnet   # the comparison: pass rate, forbidden edits, scope creep, cost, time
```

The report also splits each run's cost by agent (main, scout, reviewer, adversary…), so you can see which step a change made cheaper or dearer.

Four starter tasks ship in `evals/tasks/` (a bug fix, a feature with an implied requirement, a raw-dump request with a file nobody may touch, and a download route with a path-traversal trap). Add your own from real tickets, or point a task at a commit of a real repository. Run it before and after you change a skill: a prompt change that doesn't move the numbers isn't an improvement. Details: **[evals/README.md](evals/README.md)**.

## 📚 Documentation

| Guide | |
|---|---|
| [Installation](docs/installation.md) | Plugin, project install, team setup, update, remove |
| [Architecture](docs/architecture.md) | Components, the pipeline, and how intent is kept, as diagrams |
| [Getting started](docs/getting-started.md) | Your first run, start to finish |
| [Examples](docs/examples.md) | What to type for bugs, features, refactors, perf, PRs, triage, questions |
| [Writing a blueprint](docs/blueprint.md) | Make the factory follow your architecture, for any stack |
| [Workspaces](docs/workspaces.md) | One task across several repos: setup, the contract, proof, one PR per repo |
| [Testing](docs/testing.md) | What CI checks, and how skills are evaluated |
| [Troubleshooting](docs/troubleshooting.md) | When something does not work |
| [Scope](SCOPE.md) | What Cox will not do, and why |
| [Releasing](RELEASING.md) | Versions, changelog, tags |

## 🗂️ Repository layout

```
cox-factory/
├── .claude-plugin/        plugin.json (the cox plugin), marketplace.json (cox + cox-ba)
├── .mcp.json              Playwright MCP server (pinned) for the browser checks
├── .github/workflows/     check.yml (every PR) · release.yml (on a version tag)
├── skills/
│   ├── mode/              SKILL.md (the entry point), worker.md, playbooks/, references/, risk.mjs, workspace.mjs, checks.mjs, resume.mjs
│   ├── lite/              the short cycle, reusing mode's laws, risk.mjs and reviewer
│   ├── setup/ blueprint/  set up a repo · the blueprint (templates/, stacks/)
│   ├── readback/ plan/ build-slice/ debug/ review/ prove/ security-pass/   role skills
│   ├── tasks/ sentry-triage/ sentry-fix/ pr-review/ babysit-pr/ investigate/ triage/ teach-me/
│   └── test-cases/ regression/ ui-audit/ bug-report/                     QA skills
├── agents/                the 8 agents
├── hooks/                 guard.mjs (PreToolUse) · session-start.mjs · hooks.json · README.md
├── ba/                    the cox-ba plugin: its own skills, agent, README and CHANGELOG
├── scripts/
│   ├── validate-plugin.mjs  checks both plugins (CI)
│   ├── lint.mjs             checks a repo's or a workspace's .cox/ without Claude (CI)
│   ├── scan-private.mjs     no private strings before a push
│   ├── eval.mjs             baseline vs factory comparison
│   └── install.mjs          project or global install without the plugin system
├── evals/                 tasks with hidden acceptance tests, scoring
├── test/                  vitest: hooks, scripts, validator, evals
└── docs/                  guides
```

## 🧱 Part of Cox

cox-factory and [cox-ba](ba/README.md) **are** Cox. The old Cox app (a local server, web UI and its own bots) was retired: everything now runs inside Claude Code, on your own Claude plan, with nothing extra to install or run. `.cox/` in your repo holds the shared rules and links, committed so the whole team uses the same ones.

## 🤝 Contributing

Contributions are welcome: new playbooks, stack presets, sharper agent prompts, docs and bug fixes. Read **[CONTRIBUTING.md](CONTRIBUTING.md)** to get started, and follow the **[Code of Conduct](CODE_OF_CONDUCT.md)**. Security issues: see **[SECURITY.md](SECURITY.md)**.

## 🙏 Credits

cox-factory is original writing, shaped by ideas from [pstack](https://github.com/cursor/plugins/tree/main/pstack), [superpowers](https://github.com/obra/superpowers), [Matt Pocock's skills](https://github.com/mattpocock/skills) and [super-board](https://github.com/EricTechPro/super-board). All MIT. Details in **[CREDITS.md](CREDITS.md)**.

## 📄 License

[MIT](LICENSE) © Kinley Rabgay
