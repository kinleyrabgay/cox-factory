# Plan file template

Path: `.cox/runs/plans/<issue>-<kebab-slug>.md`. The planner writes the top half; later stages fill their own sections. Keep it dense: every phase names a file and traces to an AC.

```markdown
# Plan: <feature or fix>

Issue: #<n> · Playbook: <name> · Complexity: L | M | H · Areas: <blueprint areas>
Base: <branch>@<sha>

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
<Mark `Independent of: Phase X` only when phases can run in parallel.>

## Test cases

| ID | AC | Level | Case | Expected | Proven by | Status |
|----|----|-------|------|----------|-----------|--------|
| TC1 | 1 | unit | <case> | <expected> | `<spec path>` | todo |

Level is the cheapest that proves the case: `unit`, `integration`, `e2e`, or `manual` (proven on a blueprint surface). Cover for each AC: happy path, edges (empty, zero, null vs empty string, one vs many, max), errors (API failure, validation, permission), regressions in sibling flows, and every surface the blueprint lists for UI work.
Status: `todo` → `pass` | `fail` | `manual-pending`.

## Assumptions

<or "none">

## Ledger

<Rulings, one per line. See ledger.md.>

## Build log

- `path` — CREATE | UPDATE — what (task <n>, commits <sha>..<sha>)

**Deviations:** <rule id — what — why | none>

## Review rounds

| Round | Spec | Quality | Findings | Result |
|-------|------|---------|----------|--------|

## Evidence

<Commands and output excerpts, or links to files holding them.>
```
