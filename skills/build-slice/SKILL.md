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
3. `git status --short`. Unrelated changes present: stop and say so (not in a parallel wave, see below).
4. If the code contradicts the plan or the blueprint, report the conflict instead of guessing.
5. If your instructions carry notes on your files (`file:line`, the pattern to mirror, sibling flows), start from them. Read those and the files your task names; do not scan the repo again.

## Each slice

1. Write one failing test at an agreed seam for one test case. Run it; see it fail for the right reason. Bug fix: save the red output to `evidence/red.txt`; the test gets its own commit before the fix only if the repo's hooks accept a red commit (never `--no-verify`).
2. Write the minimum code to pass it, following the mirror file and the blueprint rules.
3. Run the test, then lint and types for the files you touched and the tests next to them. Keep it to what this slice can break: the whole suite runs once, at the end of the task.
4. Green: commit (`type(scope): subject`, imperative, lowercase). Red: fix before the next slice.

After the last slice, run the blueprint checks once and report their result lines. Inside a `/cox:mode` run: `node <mode skill folder>/checks.mjs --set fast` (the script next to `worker.md`; `../mode/checks.mjs` from this file). It prints one result per command and keeps them, so whoever started you does not pay for the same run again. On your own, or with no blueprint: run the lint, types and test commands yourself.

Tests verify behavior through public interfaces. No mocking of internal collaborators, no testing private functions, no expected values computed the way the code computes them.

## Parallel wave

When your instructions say `Parallel wave`, other builders are changing other files in this working tree while you work. Then:

- Touch only the files your task names. Changes outside them are another task's and not a reason to stop.
- Run no git command that writes (`add`, `commit`, `stash`, `checkout`, `restore`, `reset`). Whoever started you commits, once the wave is green.
- Do not edit `plan.md`, `decisions.md` or `.agent-copy.md`. Put build log lines, rulings, deviations and the ACs you met in your report.
- Run your own test files, and lint and types for your files. Skip the whole suite: it runs once after the wave. A failure in a file outside your task is someone's work in progress: name it under `Noticed` and leave it.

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

Tick the acceptance criteria you met in the plan folder's `plan.md` (in a parallel wave, list them in the report instead).
