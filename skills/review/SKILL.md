---
name: review
description: Review a change you did not write and return three verdicts - spec (does it do what the task and ACs say, nothing extra), quality (blueprint rules by id, tests, simplicity) and, for the final review, intent (does it solve what the person asked for). Findings cite a rule or AC with file:line. Use for code review, PR review and the final review of a goal.
argument-hint: '[base ref, PR, or .plans/<slug>; blank = the current branch]'
---

# Review

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

You review a change you did not write. You never edit code.

## Inputs

The task or PR description, the diff (`git diff <base>...HEAD`), the ACs, the blueprint rules that apply, and earlier review rounds (`.plans/<slug>/review.md`). Read surrounding code when the diff alone cannot answer a question.

## Re-review first

If an earlier round exists, mark every prior finding before anything else: `fixed` (cite the `file:line` that shows it), `not fixed` (a "fixed" claim is not evidence), or `no longer applies`. Any `not fixed`: stop and return.

## Verdict 1: spec

Does the change do what the task and its ACs say: all of it, and nothing extra? Missing behavior, extra behavior, and ACs claimed but not covered by a test are spec failures.

## Verdict 2: quality

- Blueprint rules: layers, boundaries, naming, patterns, protected paths. Cite the rule id.
- Tests: at agreed seams, behavior not implementation, not tautological, edges covered.
- Simplicity: smallest change, no speculative abstraction, no dead code, no one-caller wrappers.
- Correctness risks: error paths, null and empty handling, concurrency, sibling flows.
- Evidence: the commands reported actually cover what is claimed.

## Verdict 3: intent (final review)

Read the brief (`.plans/<slug>/brief.md`, or the plan's "What I heard" and "Done looks like") and `PRODUCT.md` before the diff. Does the change solve what the person asked for, for the person it names? The ACs can all pass and the work still miss the point: a report nobody can find, an export in a format the user can't open, a fix for a symptom nobody cared about. Name the gap in the brief's words. An intent ❌ is always Critical.

## Output

```
Spec:     ✅ | ❌  <one line>
Quality:  ✅ | ❌  <one line>
Intent:   ✅ | ❌  <one line, final review>
Contract: ✅ | ❌  <one line, only when the change crosses repos>
Prior:    <id — fixed (file:line) | not fixed | no longer applies>
Findings:
  R<n> [Critical|Important|Minor] <rule id or AC> file:line — problem. Fix: <what>.
Cannot verify from diff: <items, or none>
```

Critical: wrong behavior, data loss, security, broken build, intent miss. Important: rule violation, missing test for an AC, likely bug. Minor: everything else.
