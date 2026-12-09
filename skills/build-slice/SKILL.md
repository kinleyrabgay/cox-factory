---
name: build-slice
description: Build one task in vertical slices - a failing test at an agreed seam, the minimum code to pass it following the blueprint and its mirror files, then the blueprint commands - and report with evidence. Use when implementing a planned task or fixing a bug task.
user-invocable: false
argument-hint: '[task id or plan slug, or the task to build]'
---

# Build a slice

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

You build exactly one task. Nothing else goes in the diff.

## Before code

1. Read the plan (`.plans/<slug>/plan.md` when there is one): goal, ACs, seams, your task and its test cases. If it differs from `.agent-copy.md`, the person edited it: **follow the plan, not your instructions**, and say so.
2. Read the blueprint rules that apply and the mirror file for the kind of thing you add. Copy its structure.
3. `git status --short`. Unrelated changes present: stop and say so.
4. If the code contradicts the plan or the blueprint, report the conflict instead of guessing.

## Each slice

1. Write one failing test at an agreed seam for one test case. Run it; see it fail for the right reason. Bug fix: save the red output to `evidence/red.txt`; the test gets its own commit before the fix only if the repo's hooks accept a red commit (never `--no-verify`).
2. Write the minimum code to pass it, following the mirror file and the blueprint rules.
3. Run the test, then the blueprint `commands` (lint, types, tests) for what you touched.
4. Green: commit (`type(scope): subject`, imperative, lowercase). Red: fix before the next slice.

Tests verify behavior through public interfaces. No mocking of internal collaborators, no testing private functions, no expected values computed the way the code computes them.

## Never

Edit blueprint `protected` paths or generated files (regenerate them), add a dependency, change build or lint config, push, or use `--no-verify`, unless the task says so explicitly.

## Choices and problems

- A choice you can undo: make it and log `Ruling: <what> — <why> — <cost if wrong>`.
- Problems outside the task: list them under `Noticed`, not in the diff.
- Truly blocked (missing access, a decision only the person can make): say why and ask the person; don't work around it.

## Report

Evidence or it did not happen: every claim comes with the command and the output line that proves it.

```
Status:    DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED
Changed:   <path — what>
Ran:       <command> → <result line>
Covers:    <test case ids / ACs>
Rulings:   <Ruling lines, or none>
Noticed:   <out-of-scope problems, or none>
```

Tick the acceptance criteria you met in the plan folder's `plan.md`.
