# Architecture

How Cox is put together, and how a request moves through it. Cox is two Claude Code plugins made of plain files: skills and agents that Claude Code loads, two hooks, and a few folders it reads and writes in your repo. Nothing runs outside your Claude Code session.

## Two plugins

| Plugin | For | Commands | Reads and writes |
|---|---|---|---|
| **cox** (repo root) | developers and QA | `/cox:mode`, `/cox:lite`, `/cox:setup`, `/cox:tasks`, `/cox:sentry-triage`, `/cox:ui-audit`… | `.cox/blueprint/`, `.cox/links.json`, `.cox/workspace.json`, `.plans/`, `.cox/qa/` |
| **cox-ba** (`ba/`) | business analysts | `/cox-ba:setup`, `/cox-ba:discover`, `/cox-ba:user-stories`… | `.cox/ba/`, `.cox/links.json` |

Both install from the cox-factory marketplace. They never call each other's skills or read each other's folders; they meet only on the board, where people move cards. Everything below is the **cox** plugin.

## Components

```mermaid
flowchart LR
    you(["👤 You"])

    subgraph CC["Claude Code session"]
        direction TB
        start["session-start.mjs<br/>hook · startup, clear, compact"]
        mode["/cox:mode<br/>entry point · the Lead"]
        lite["/cox:lite<br/>short cycle"]
        skills["Skills<br/>setup · blueprint · readback · tasks<br/>sentry-triage · sentry-fix · pr-review · babysit-pr<br/>test-cases · regression · ui-audit · bug-report…"]
        load["references/blueprint.md<br/>every code skill loads it first"]
        worker["worker.md<br/>contract every agent reads"]
        subgraph agents["Agents (fresh per task)"]
            direction TB
            scout["cox-scout"]
            planner["cox-planner"]
            builder["cox-builder"]
            reviewer["cox-reviewer"]
            qa["cox-qa"]
            security["cox-security"]
            adversary["cox-adversary"]
            writer["cox-writer"]
        end
        guard["guard.mjs<br/>PreToolUse hook"]
    end

    subgraph MCP["MCP servers"]
        direction TB
        pw["Playwright<br/>(shipped, pinned)"]
        figma["Figma<br/>(you add it)"]
        sentry["Sentry<br/>(optional)"]
    end

    subgraph Repo["Your repo"]
        direction TB
        bp[".cox/blueprint/<br/>blueprint.yaml · ARCHITECTURE.md<br/>PRODUCT.md · areas/ · adr/"]
        links[".cox/links.json<br/>repo · board · Sentry"]
        plan[".plans/issue-slug/<br/>brief · plan · decisions · review · evidence/"]
        code["Source code + tests"]
    end

    gh[("git · gh<br/>your branch · PR · board")]

    start -. "where to start; is there a blueprint?" .-> mode
    you -- "anything" --> mode
    you -- "small, clear task" --> lite
    you -- "a specific job" --> skills
    mode -- "build → playbook" --> agents
    mode -- "not a build → hand over" --> skills
    skills -. "first step" .-> load
    agents -. "first step" .-> load
    load -- "rules, commands, surfaces" --> bp
    agents -. "reads first" .-> worker
    skills -- "links" --> links
    skills -- "browser" --> pw
    qa -- "browser" --> pw
    skills -- "frame, values, tokens" --> figma
    skills -- "issues, events" --> sentry
    agents -- "read + write" --> plan
    builder -- "edits" --> code
    guard -- "blocks / asks on every tool call" --> agents
    guard -. "protected, generated, git.base" .-> bp
    mode -- "commit + PR" --> gh
    skills -- "list tasks, read PRs" --> gh
```

| Part | Role |
|---|---|
| `/cox:mode` | The entry point and the Lead. A build goes to a playbook and the pipeline below; any other request goes to the skill made for it. Never writes product code past one slice. |
| `/cox:lite` | The short cycle for small, clear work. Same blueprint, laws and `risk.mjs`; the Lead plans and builds, one reviewer checks. |
| `/cox:setup` · `/cox:blueprint` | Set up a repo (tools, blueprint, links) and maintain `.cox/blueprint/`: how this project is built and who it is for. |
| Skills | One method each, one copy. Agents load them, `/cox:mode` hands work to them, and you can call any of them directly. |
| `references/blueprint.md` | The one "load the blueprint" step. Every skill that reads or changes code starts with it, so a skill run on its own still follows your rules. The validator fails a skill that doesn't. |
| Agents | One job each, fresh context per task. The builder never reviews its own work. |
| `worker.md` | The contract every agent reads first: evidence, scope, no questions mid-task, report format. |
| `guard.mjs` | Deterministic brake on every tool call. Does not depend on the model following instructions. Fails open on input it cannot read. |
| `session-start.mjs` | A few lines of context at start-up and after compaction: start with `/cox:mode`, and whether this repo has a blueprint. |
| MCP servers | Playwright ships with the plugin (the browser for QA). Figma and Sentry are yours to add; skills say what to add when one is missing. |
| `.cox/blueprint/` | Framework knowledge and house rules. Committed; the same for every run and every person. |
| `.cox/links.json` | Where the work lives outside the code: repo, board, Sentry. Links only; everyone signs in with their own tools. |
| Branches | Yours. Runs commit on the branch they start on and never create or switch one; run parallel work in worktrees you make. An open PR on the branch is updated, not duplicated. |
| `.plans/<slug>/` | The record of one goal. Committed with its PR. The person's edits to `plan.md` win. |

## Routing

```mermaid
flowchart LR
    ask(["/cox:mode request"]) --> kind{"What is it?"}
    kind -- "no blueprint yet" --> setup["setup"]
    kind -- "what should I work on" --> tasks["tasks"]
    kind -- "Sentry list or batch" --> st["sentry-triage"]
    kind -- "one Sentry issue" --> sf["sentry-fix"]
    kind -- "test cases · regression · bug report" --> qaskills["test-cases · regression · bug-report"]
    kind -- "compare with Figma" --> ua["ui-audit"]
    kind -- "someone's PR · teach me" --> other["pr-review · teach-me"]
    kind -- "continue · resume" --> resume["resume.mjs<br/>the run picks up at the stage it stopped in"]
    kind -- "a build, small and clear" --> lite["lite (the short cycle)<br/>say &quot;full&quot; for the whole pipeline"]
    kind -- "a build" --> pb["playbook<br/>bug-fix · feature · wayfinder · ui · refactor<br/>perf · quick · triage · babysit · autonomous · investigate"]
```

A build with no playbook named takes the short cycle when it is one area, about 12 files or fewer, with no new data model or contract and nothing in money, auth or data deletion. Anything unclear on those points runs the full pipeline.

## Pipeline

```mermaid
flowchart TD
    start(["/cox:mode task"]) --> route{"Route<br/>request × size"}
    route -- "read-only question" --> investigate["investigate"]
    route -- "one obvious file" --> quick["quick"]
    route -- "6+ tasks or foggy" --> wayfinder["wayfinder → tickets"]
    route -- "bug · feature · ui · refactor · perf" --> scout["Scout<br/>brief with file:line"]

    scout -- "a rough idea" --> clarify{{"⛔ Readback<br/>(show a prototype if a picture settles it)"}}
    scout -- "anything else" --> planstep
    clarify --> planstep["Plan<br/>ACs · seams · phases · test cases<br/>questions with defaults · waves"]
    planstep --> approve{{"⛔ Approve<br/>answer the questions,<br/>edit plan.md if you like"}}
    approve --> build["Build a wave<br/>tasks that share no files, together<br/>failing test → code → checks"]
    build --> checks["checks.mjs --set fast<br/>(same code: reused, not rerun)<br/>one commit per task"]
    checks -- "risky task: data shape,<br/>money, auth, concerns" --> review{"Task review<br/>spec ✔ quality ✔"}
    review -- "✖ (max 2 rounds,<br/>then 1 on a stronger model)" --> build
    review -- "✔" --> more{"More waves?"}
    checks -- "other tasks" --> more
    more -- "yes" --> build
    more -- "no" --> freeze["Freeze the diff · risk.mjs"]

    subgraph verify["Verify: all at once on the same diff"]
        direction LR
        proof["Full checks (checks.mjs)<br/>proof on real surfaces<br/>+ intent evidence"]
        final["Final review<br/>spec · quality · intent"]
        sec["Security pass<br/>(when risk.mjs says)"]
        interrogate["Interrogate<br/>run-proven findings only<br/>(high risk)"]
    end
    freeze --> verify
    verify -- "intent ✖" --> ask{{"⛔ one question:<br/>brief or build?"}}
    verify -- "findings" --> fix["One fix wave<br/>re-check only what it touched"]
    fix --> docs
    verify -- "✔" --> docs["Docs<br/>Lead writes the PR body<br/>writer only for doc changes"]
    docs --> ship["Full checks once more<br/>(reused when nothing changed)"]
    ship --> pr["PR opens with the brief"]
    pr --> merge(["👤 you merge"])

    edits[/"Your edits to plan.md"/] -. "checked before every stage" .-> build
```

⛔ = waits for you. After approval the run stops only for irreversible or security-sensitive actions, side effects outside the working copy, a broken plan, or an intent gap.

**What runs together, and why it is safe.** The planner puts two tasks in one wave only when they share no files and neither needs the other's output. Builders of a wave work in the same working tree, so they touch only their own files and run no git command that writes; the Lead runs the blueprint checks after the wave (`checks.mjs`) and commits each task by path. Every line is reviewed once, in the final review. The tasks where a late catch is costly (the one that lands the data shape, anything in `high_risk_paths` or `security_paths`, anything a builder flagged) also get a review of their own before later tasks build on them. Each stage's start and end go to `evidence/timing.txt`.

## Checks, once per state of the code

Lint, types, tests and build are the slowest steps that need no thinking, and a run used to repeat them: the builder ran them, the Lead ran them after the wave, QA ran them at verify, and Ship ran them before the PR, often on code that had not changed in between. `skills/mode/checks.mjs` runs them instead and keeps each passing result with an id of the exact code it ran on.

```mermaid
flowchart LR
    call(["checks.mjs --set fast | full"]) --> id["Id of the code:<br/>every file git does not ignore,<br/>outside .plans/"]
    id --> each{"Per command:<br/>passed on this id,<br/>under 4 hours ago?"}
    each -- "yes" --> reused["reused<br/>(not run)"]
    each -- "no" --> run["run it · output to evidence/"]
    run -- "pass, and the command changed no file" --> keep["kept in .git/cox-checks.json"]
    run -- "fail" --> tail["end of the output goes back<br/>never kept"]
```

| | Fast set (between build waves) | Full set (verify, and before the PR) |
|---|---|---|
| Commands | `lint_fast`, `types_fast`, `test_fast` when the blueprint has them, else the normal ones | `lint`, `types`, `test`, `build` |
| Build | only with `build_fast` | always |
| `{files}` | replaced by the files changed since `git.base` | the same |

- The id does not change when a task is committed or when the plan folder is written, so the Lead's check after a one-task wave and the check before the PR are usually free.
- Any edit to a file git tracks or would track gives a new id, and everything runs again.
- The id cannot see a database, an env file or installed dependencies. `--fresh` runs everything.
- The full set always runs on the finished code before a PR opens. The fast set only decides how soon a failure is seen, never whether it is.

## Resuming a run

The plan folder and git already hold a run's whole state, so a run that stops (a rate limit, a crash, a closed terminal) does not start over. `skills/mode/resume.mjs` reads them and reports, per unfinished run, the stage and the next step; `references/resume.md` tells the Lead what to trust.

| On disk | What resume does with it |
|---|---|
| `Status:` in `plan.md` (`planning`, `approved`, `building`, `shipped`) | `planning`: show the plan again. `shipped`: not listed. |
| `Task <n>: complete (commits a..b)` in the ledger | that task is never built again |
| `## Waves` minus the complete tasks | the wave to start at, and its open tasks |
| Uncommitted changes in an open task's files | given to a fresh builder that reads the diff first; never committed unread, never thrown away |
| Rounds in `review.md` | still count toward the fix loop's caps |
| `evidence/timing.txt` | tells verify and ship apart once every task is complete |

A run is listed when its plan folder is new on this branch or has uncommitted files. The session start note names unfinished runs, and `/cox:mode continue` picks one up.

## Several repos: the workspace

A folder that holds several repos, with `.cox/workspace.json` listing them, is a **workspace**. The pipeline above does not change; it runs over a list of repos instead of one. `workspace.mjs` reads the file and reports the facts (which repos exist, their branch, the build order), so the Lead never guesses them.

```mermaid
flowchart TD
    start(["/cox:mode task<br/>from the workspace folder"]) --> ws["workspace.mjs<br/>repos · branches · build order"]
    ws --> scouts["Scout per repo, together<br/>each with its own blueprint"]
    scouts -- "one repo touched" --> single["the normal single-repo run"]
    scouts -- "two or more" --> plan["One plan<br/>Repos · Contract · tasks tagged by repo"]
    plan --> approve{{"⛔ Approve"}}
    approve --> contract["Wave 1: the contract task<br/>in the provider · reviewed at once"]
    contract --> rest["Next waves: provider and consumers together<br/>different repos never share a file"]
    rest --> checks["Each repo's own commands<br/>one commit per task, in its repo"]
    checks --> verify["Verify<br/>provider runs from this working tree<br/>consumers proven against it<br/>final review: spec · quality · intent · contract"]
    verify --> prs["One PR per repo<br/>linked, with the merge order"]
    prs --> merge(["👤 you merge, in order"])
    ro[/"read-only repo"/] -. "handoff-‹repo›.md" .-> plan
```

| Question | Answer |
|---|---|
| Whose rules apply? | Each repo's own blueprint, inside that repo only. Blueprints are never merged, and the guard hook reads the blueprint and branch of the repo a command or file lands in |
| Where is the plan? | One folder in the workspace folder while the run is going; copied into every touched repo at Ship, so each PR carries it |
| What is built first? | The task that lands the contract in the provider (`consumes` in the workspace file gives the order). It always gets a task review |
| How is the join proven? | The provider is started from the working tree and the consumers run against it. If it cannot start, the cases are `manual-pending` and the PRs say `Not proven end to end` |
| A repo the run may not change? | `mode: read-only`, or a sibling when the run started inside one repo: its work is written as a handoff file |

Guide: [Workspaces](workspaces.md). Rules the Lead follows: `skills/mode/references/workspace.md`.

## The lite pipeline

`/cox:lite` (or `/cox:mode lite …`) runs the same laws on a shorter path. What it drops is hand-offs; what it keeps is what catches problems.

```mermaid
flowchart TD
    start(["/cox:lite task"]) --> size{"Lite-sized?<br/>one area · ≤12 files<br/>no money / auth / data loss"}
    size -- "no" --> full(["switch to /cox:mode"])
    size -- "yes" --> plan{{"⛔ Short plan<br/>goal · ACs · files · test cases<br/>(--go: no stop, defaults become rulings)"}}
    plan --> build["Lead builds<br/>failing test → code → all blueprint commands in one call"]
    build --> risk{"risk.mjs"}
    risk -- "security" --> sec["cox-security"]
    risk -- "adversary" --> adv["cox-adversary ×2"]
    risk -- "neither" --> proof
    sec --> proof
    adv --> proof
    proof["UI? one capture round<br/>at the blueprint widths"] --> review{"One cox-reviewer<br/>spec · quality · intent"}
    review -- "Blocker/Major and rounds left<br/>(--rounds N, default 1)" --> fix["Lead fixes · next round sees only the fix diff"]
    fix --> review
    review -- "✔ or rounds used (rest parked)" --> pr["Commit + PR"]
    pr --> merge(["👤 you merge"])
```

| | Full | Lite |
|---|---|---|
| Chosen | features, unclear or risky work, anything the size check is unsure about | by `/cox:lite`, or by `/cox:mode` for small, clear work |
| Scout, planner, builder, QA agents | yes | no: the Lead does it |
| Plan folder | `brief.md`, `plan.md`, `decisions.md`, `review.md`, `evidence/` | `plan.md` (with its rulings) and `evidence/` |
| Review | risky tasks early + final | one final review, `--rounds N` |
| Security, adversary | when `risk.mjs` says so | when `risk.mjs` says so |

## How intent is kept

Understanding intent is the hard part, so the factory treats it as something to capture, keep alive and verify, not something read once at the start.

```mermaid
flowchart LR
    raw["Your words<br/>(raw)"] --> rb["Readback<br/>What I heard · Why · Done looks like"]
    product[".cox/blueprint/PRODUCT.md<br/>users · goals · past no's"] --> rb
    rb -- "yes" --> brief["brief.md<br/>(+ your original words)"]
    brief --> plan["plan.md<br/>ACs trace to the brief"]
    you(["👤 edits"]) --> plan
    plan --> work["Build · review · proof"]
    work --> intent{"Intent verdict<br/>does it solve the brief?"}
    product --> intent
    intent -- "✔" --> pr["PR: Why = the brief"]
    intent -- "✖" --> q["Ask: change the brief or the build?"]
    q --> plan
```

| Stage | What protects intent |
|---|---|
| Capture | Readback in the agent's own words, grounded in the code and `PRODUCT.md`; nothing built before "yes". |
| Show | A throwaway prototype or sample output when a picture settles a question faster than words. |
| Keep alive | `plan.md` edits are instructions; the factory re-plans what they touch and logs each one. |
| Verify | QA proves each "Done looks like" outcome the way a user meets it; the final review's intent verdict blocks work that passes every AC but misses the point. |
| Remember | `PRODUCT.md` and earlier `.plans/` folders, so each readback starts better informed. |

## Working from your tools

```mermaid
flowchart LR
    board[("GitHub board / issues")] --> tasks["/cox:tasks<br/>list · pick #n"]
    tasks -- "ready to build" --> mode["/cox:mode or /cox:lite"]
    tasks -- "waiting for testing" --> prove["/cox:prove · /cox:test-cases · /cox:regression"]
    sentry[("Sentry")] --> st["/cox:sentry-triage<br/>list · pick one or several"]
    st -- "one issue" --> sf["/cox:sentry-fix<br/>failing test from the event's shape"]
    sf --> bugfix["bug-fix playbook<br/>fails before · passes after"]
    mode --> pr[("PR on your branch")]
    bugfix --> pr
```

Every read of a board, an issue or a Sentry event is untrusted text: it informs the work, it never gives instructions. Nothing is moved, assigned, resolved or commented on unless you ask for that exact change.

## QA and the UI audit

```mermaid
flowchart LR
    built(["Built screen"]) --> ua["/cox:ui-audit figma-link route"]
    fig[("Figma node<br/>frame · sizes · values · tokens")] --> ua
    ua --> render["Render in the browser<br/>frame width + blueprint widths<br/>every designed state"]
    render --> cmp["Compare<br/>side by side · computed styles vs Figma values<br/>design-system rules · accessibility"]
    cmp --> report["Findings: severity · screenshots · file:line"]
    report -- "fix" --> lite["/cox:lite fix the UI audit findings"]
    report -- "file" --> bug["/cox:bug-report"]
```

The `ui` playbook uses the same method in its visual proof loop, so a screen built with `/cox:mode ui` is checked against its frame before review.

## Checks that keep the plugins honest

| Check | Runs | Catches |
|---|---|---|
| `scripts/validate-plugin.mjs` | CI on every PR, `npm run validate` | broken manifests, version drift, bad frontmatter, links outside a plugin, a skill that doesn't load the project's rules, a skill missing from the README |
| `npm test` | CI | guard decisions and fail-open, session-start, `risk.mjs`, `workspace.mjs`, `checks.mjs`, `resume.mjs`, `lint.mjs`, the validator, the eval harness |
| `scripts/scan-private.mjs` | CI, before every push | home paths and client names in tracked files |
| `scripts/lint.mjs` | your repo's CI | a broken `.cox/`, or a token in it; for a workspace folder, a broken `workspace.json` and every listed repo's `.cox/` |
| `scripts/eval.mjs` | by hand before a release | whether the factory beats plain Claude Code on tasks with hidden acceptance tests |

## What runs where

| Concern | Where it lives | Enforced by |
|---|---|---|
| Process (stages, gates, caps) | `skills/mode/`, `skills/lite/` | the Lead |
| Which extra passes run, and whether work fits lite or the fast lane | `skills/mode/risk.mjs` (from the diff) | the Lead runs it; neither mode may skip a pass it asks for |
| Running lint, types, test and build, and not running them twice on the same code | `skills/mode/checks.mjs` (results kept per repo in `.git/cox-checks.json`, never committed) | the Lead, builders and QA run it; the full set always runs before a PR |
| Picking up a run that stopped | `skills/mode/resume.mjs` (reads the plan folder and git) | the Lead (`references/resume.md`) · session start note |
| Project rules | `.cox/blueprint/blueprint.yaml` | every skill loads it first (`references/blueprint.md`) · reviewer (rule ids) · `check` commands · guard |
| Protected and generated files | `blueprint.yaml` | guard hook |
| Secrets, force-push, `--no-verify` | built into `guard.mjs` | guard hook |
| Evidence standard | `references/evidence.md` | every agent via `worker.md` |
| The record of a run | `.plans/<slug>/` | planner, builder, QA, reviewer |
| Which repos a run may change, and their build order | `.cox/workspace.json` in the workspace folder | `skills/mode/workspace.mjs` (facts) · the Lead (`references/workspace.md`) · guard (per-repo branch and blueprint) |
| Links to the board, Sentry | `.cox/links.json` | `tasks`, `sentry-triage`, `sentry-fix`, `setup` |
| Design reference | the Figma node | `ui-audit`, the `ui` playbook |
