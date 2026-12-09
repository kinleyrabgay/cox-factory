# Architecture

How cox-factory is put together, and how a request moves through it. The factory is plain files: skills and agents that Claude Code loads, one hook, and two folders it reads and writes in your repo.

## Components

```mermaid
flowchart LR
    you(["👤 You"])

    subgraph CC["Claude Code session"]
        direction TB
        readback["/readback<br/>skill"]
        coxmode["/cox-mode<br/>skill · the Lead"]
        coxlite["/cox-lite<br/>short cycle · Lead builds"]
        blueprintskill["/blueprint<br/>skill"]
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
        end
        guard["guard.mjs<br/>PreToolUse hook"]
    end

    subgraph Repo["Your repo"]
        direction TB
        bp[".cox/blueprint/<br/>blueprint.yaml · ARCHITECTURE.md<br/>PRODUCT.md · areas/ · adr/"]
        plan[".plans/issue-slug/<br/>brief.md · plan.md · decisions.md<br/>review.md · evidence/"]
        code["Source code + tests"]
    end

    git[("git · gh<br/>your branch · PR")]

    you -- "rough idea / task" --> readback
    you -- "task" --> coxmode
    you -- "small, clear task" --> coxlite
    coxlite -- "one reviewer · security/adversary when risk.mjs asks" --> agents
    coxlite -- "edits" --> code
    you -- "edits plan.md any time" --> plan
    readback -- "confirmed brief" --> coxmode
    coxmode -- "brief + rule ids + mirror files" --> agents
    agents -. "reads first" .-> worker
    blueprintskill -- "init · lint · show · learn" --> bp
    agents -- "read rules, commands, surfaces" --> bp
    agents -- "read + write" --> plan
    builder -- "edits" --> code
    guard -- "blocks / asks on every tool call" --> agents
    guard -. "reads protected, generated, git.base" .-> bp
    coxmode -- "commit + PR" --> git
```

| Part | Role |
|---|---|
| `/readback` | Turns a rough idea into a confirmed brief before any work. `/cox-mode` runs it by itself for raw dumps. |
| `/cox-mode` | The Lead. Routes to a playbook, runs the pipeline, delegates, makes rulings, ships. Never writes product code past one slice. |
| `/cox-lite` | The short cycle for small, clear work. Same blueprint, laws and `risk.mjs`; the Lead plans and builds, one reviewer checks. |
| `/blueprint` | Creates and maintains `.cox/blueprint/`: how this project is built and who it is for. |
| Agents | One job each, fresh context per task. The builder never reviews its own work. |
| `worker.md` | The contract every agent reads first: evidence, scope, no questions mid-task, report format. |
| `guard.mjs` | Deterministic brake on every tool call. Does not depend on the model following instructions. |
| `.cox/blueprint/` | Framework knowledge and house rules. Committed; the same for every run. |
| Branches | Yours. Runs commit on the branch they start on and never create or switch one; run parallel work in worktrees you make. An open PR on the branch is updated, not duplicated. |
| `.plans/<slug>/` | The record of one goal. Committed with its PR. The person's edits to `plan.md` win. |

## Pipeline

```mermaid
flowchart TD
    start(["/cox-mode task"]) --> route{"Route<br/>request × size"}
    route -- "read-only question" --> investigate["investigate"]
    route -- "one obvious file" --> quick["quick"]
    route -- "6+ tasks or foggy" --> wayfinder["wayfinder → tickets"]
    route -- "bug · feature · ui · refactor · perf" --> scout["Scout<br/>brief with file:line"]

    scout --> clarify{{"⛔ Clarify<br/>readback for raw dumps<br/>(show a prototype if a picture settles it)"}}
    clarify --> planstep["Plan<br/>ACs · seams · phases · test cases"]
    planstep --> approve{{"⛔ Approve<br/>(you may edit plan.md)"}}
    approve --> build["Build slice<br/>failing test → code → blueprint commands"]
    build --> review{"Task review<br/>spec ✔ quality ✔"}
    review -- "✖ (max 3 rounds,<br/>then 2 on a stronger model)" --> build
    review -- "✔, more tasks" --> build
    review -- "✔, last task" --> proof["Proof on real surfaces<br/>+ intent evidence"]
    proof --> sec["Security pass"]
    sec -- "high risk" --> interrogate["Interrogate<br/>run-proven findings only"]
    sec --> final{"Final review<br/>spec · quality · intent"}
    interrogate --> final
    final -- "intent ✖" --> ask{{"⛔ one question:<br/>brief or build?"}}
    final -- "✔" --> pr["PR opens with the brief"]
    pr --> merge(["👤 you merge"])

    edits[/"Your edits to plan.md"/] -. "checked before every stage" .-> build
```

⛔ = waits for you. After approval the run stops only for irreversible or security-sensitive actions, side effects outside the working copy, a broken plan, or an intent gap.

## The lite pipeline

`/cox-lite` (or `/cox-mode lite …`) runs the same laws on a shorter path. What it drops is hand-offs; what it keeps is what catches problems.

```mermaid
flowchart TD
    start(["/cox-lite task"]) --> size{"Lite-sized?<br/>one area · ≤12 files<br/>no money / auth / data loss"}
    size -- "no" --> full(["switch to /cox-mode"])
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
| Scout, planner, builder, QA agents | yes | no: the Lead does it |
| Plan folder | `brief.md`, `plan.md`, `decisions.md`, `review.md`, `evidence/` | `plan.md` (with its rulings) and `evidence/` |
| Review | per task + final | one final review, `--rounds N` |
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

## What runs where

| Concern | Where it lives | Enforced by |
|---|---|---|
| Process (stages, gates, caps) | `skills/cox-mode/`, `skills/cox-lite/` | the Lead |
| Which extra passes run, and whether work fits lite or the fast lane | `skills/cox-mode/risk.mjs` (from the diff) | the Lead runs it; neither mode may skip a pass it asks for |
| Project rules | `.cox/blueprint/blueprint.yaml` | reviewer (rule ids) · `check` commands · guard |
| Protected and generated files | `blueprint.yaml` | guard hook |
| Secrets, force-push, `--no-verify` | built into `guard.mjs` | guard hook |
| Evidence standard | `references/evidence.md` | every agent via `worker.md` |
| The record of a run | `.plans/<slug>/` | planner, builder, QA, reviewer |
