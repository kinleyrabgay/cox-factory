# The plan folder

Every goal gets one folder at the repo root, committed with the code:

```
.plans/
  840-bulk-price-import/          # <issue>-<kebab-slug>; no issue: <kebab-slug>
    brief.md                      # the confirmed readback of the request, with the person's original words
    plan.md                       # the plan: the person may edit it at any time
    decisions.md                  # clarify answers, rulings, parked findings, plan edits
    review.md                     # review rounds, newest last (reviewer memory)
    evidence/                     # screenshots, logs, timings the PR links to
    .agent-copy.md                # the last plan.md the factory wrote; never committed
```

Nothing lives only in chat. Every stage reads and extends these files. That is also what lets a run that stopped (a crash, a rate limit, a closed session) continue instead of starting over: `resume.md`.

**A run across several repos** keeps this one folder in the workspace folder while it runs, adds `## Repos` and `## Contract` to `plan.md`, and copies the record into each touched repo at Ship: `workspace.md`, "The plan folder".

## Your edits win

`plan.md` belongs to the person as much as to the factory. They can change ACs, add a phase, delete a test case, or write a note in plain words, before or during the run.

**Before every stage** (and before every builder starts a task):

1. Compare `plan.md` with `.agent-copy.md`. If they are the same, carry on.
2. If they differ, the person edited the plan. Read the diff and treat it as new instructions:
   - Write `Plan edit: <what changed> — <what the factory will do about it>` in `decisions.md`.
   - Re-plan only what the edit touches. A new AC gets test cases. A removed phase is not built. A changed AC reopens the tasks and test cases that serve it.
   - Work already built that the edit makes wrong goes back to Build, and a ruling says so.
   - If the edit contradicts itself or something already merged, ask once (it counts as a stop).
3. After writing `plan.md`, copy it to `.agent-copy.md`.

Rulings never override something the person wrote. When an edit and a blueprint rule conflict, follow the edit and log it as a deviation.

## Committing

`.plans/<slug>/` is a design record. Ship stages it with the goal's files, so the PR carries its plan, decisions and evidence. Never stage `.agent-copy.md` (suggest adding `.plans/**/.agent-copy.md` to `.gitignore`). Keep evidence files small: screenshots and short logs; link long logs instead of committing them.

## plan.md

The planner writes the top half; later stages fill their own sections. Keep it dense: every phase names a file and traces to an AC.

```markdown
# Plan: <feature or fix>

Issue: #<n> · Playbook: <name> · Complexity: L | M | H · Areas: <blueprint areas>
Base: <branch>@<sha> · Status: planning | approved | building | shipped

<!-- Edit anything below. The factory reads your changes before every step. -->

## Goal

<2–3 sentences: the problem, from the user's side, and the outcome.>

## Out of scope

- <thing a reader might assume is included>

## Acceptance criteria

1. <observable and checkable>

## Seams

<The public interfaces tests will use. One line each: what it catches, what it misses. Prefer existing seams and the highest one possible.>

## Phase 0: Discovery

**Read first:** `path:lines` — why
**Mirror:** `path` — pattern (from blueprint `mirror` where it exists)
**Data:** <shapes and fields used; missing fields and how they are handled>
**Rules in play:** <blueprint rule ids and what each means here>
**Risks:** <gotchas, sibling code paths that need the same change>

## Phase N: <step>

- **CREATE | UPDATE `path`** — what. Mirror `path`. AC <k>.

## Waves

<Which tasks build at the same time. Two tasks share a wave only when they have no file in common and neither needs the other's output (a type, a route, a migration). In doubt, separate waves.>

| Wave | Task (phase) | Files | Needs | Review |
|------|--------------|-------|-------|--------|
| 1 | 1 | `path`, `path` | none | task — lands the data shape |
| 2 | 2 | `path` | task 1 | final |
| 2 | 3 | `path` | task 1 | task — `high_risk_paths` |

Why this split: <one line: what blocks what, and why it is the smallest safe split>

## Questions

<Open questions, max 5, each with the default this plan was built on. The person answers them when approving. None: write "none".>

1. <question> [planned on: <default>] — changes if answered otherwise: <phases, ACs>

## Test cases

| ID | AC | Level | Case | Expected | Proven by | Status |
|----|----|-------|------|----------|-----------|--------|
| TC1 | 1 | unit | <case> | <expected> | `<spec path>` | todo |

Level is the cheapest that proves the case: `unit`, `integration`, `e2e`, or `manual` (proven on a blueprint surface). Cover for each AC: happy path, edges (empty, zero, null vs empty string, one vs many, max), errors (API failure, validation, permission), regressions in sibling flows, and every surface the blueprint lists for UI work.
Status: `todo` → `pass` | `fail` | `manual-pending`.

## Assumptions

<or "none">

## Build log

- `path` — CREATE | UPDATE — what (task <n>, commits <sha>..<sha>)

**Deviations:** <rule id — what — why | none>

## Verification

<Summary of the final checks; details and artifacts in evidence/.>
```

## decisions.md

```markdown
# Decisions: <feature or fix>

## Clarify
1. <question> — **<answer>** (default | person)

## Ledger
Ruling: <what> — <why> — <cost if wrong>
Plan edit: <what changed> — <what the factory did>
Parked: <finding id> — <why it stays open> — <who should look>
Switch: <old playbook> → <new playbook> — <why>
Task <n>: complete (commits <base7>..<head7>, review clean | final review)
```

`## Clarify` holds the plan's `## Questions` with the answers the person gave at approval (or `default`).

Line formats and when to write each: `ledger.md`.

## review.md

One section per round, newest last. The reviewer reads the last section before a re-review.

```markdown
## Task <n> · round <r> · <date>
Spec: ✅ | ❌ · Quality: ✅ | ❌
Prior: R1 fixed (file:line) · R2 not fixed
R3 [Important] ARCH-1 file:line — problem. Fix: what.
```

## evidence/

Files named by what they prove: `tc10-375px.png`, `perf-baseline.txt`, `repro-before.txt`, `repro-after.txt`. `plan.md` → Verification links them.
