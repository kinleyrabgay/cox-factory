---
name: sentry-fix
description: Fix one Sentry issue end to end - pull the issue and its latest event, map the stack trace to this repo at the release's commit, reproduce it with a failing test built from the event's shape (never production data), then fix the root cause through the /cox:mode bug-fix flow on the current branch, prove the test fails before and passes after, and open or update the PR with "Fixes <short id>". Never resolves the issue in Sentry. Use for "fix this Sentry error", a Sentry issue id or link, or /sentry-fix.
argument-hint: '<Sentry short id (WEB-4X), issue id or link>'
disable-model-invocation: true
---

# Fix a Sentry issue

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

One production error in, a proven fix out. How to reach Sentry and how to treat event data: `../mode/references/sentry.md`. Read it first.

## 1. Understand the error

1. Pull the issue and its latest event: exception, stack trace, breadcrumbs, tags, release, environment, request, users affected, first and last seen.
2. **Map to code.** The innermost in-app frame → `file:line` in this repo. Code moved since the release: read it at the release's commit (`git log --oneline -1 <release>` or the tag, then `git show <sha>:<file>`). Walk one or two layers up until the cause is plausible.
3. **Is it still there?** The frame's code on the current branch: already changed or fixed? Say so and stop; the person decides whether to resolve it in Sentry.
4. **Already being fixed?** `gh pr list --search "<short id>"` and `gh issue list --search "<short id>"`. A match: report it and stop unless the person says go on.

## 2. Brief

Write the brief for the factory, in plain words, and show it:

```
Fix <short id>: <title>
Impact:    <users> users, <events> events since <release>, <environment>
Where:     <file:line> — <one line on the suspected cause>
Repro:     <the inputs and state that trigger it, as a test would set them up>
Done when: the new test fails on the starting commit and passes after the fix;
           <the user-facing behaviour that should happen instead>
Sentry:    <issue link>
```

The repro uses the event's **shape**, not its data: made-up ids, names and values that hit the same path. Never copy personal data, tokens or real request bodies into tests, commits or the PR.

## 3. Fix

Run the `/cox:mode` **bug-fix** playbook with that brief (or `/cox:lite` when the fix is small and clear). It plans, writes the failing test first, fixes the root cause, reviews and proves, on the current branch. Keep its laws; add only:

- The failing test reproduces **this** error: the same exception type at the same frame, before the fix.
- **Prove fail → pass:** run the new test on the starting commit (`git stash` or a temporary worktree of the base) and show it fails, then on the fix and show it passes. Both outputs go in the plan folder's evidence.
- Commit messages and the PR body say `Fixes <short id>` and link the Sentry issue.
- Can't reproduce after a real attempt: stop with what you tried and what you'd need (a breadcrumb, a tag, a feature flag state). Don't ship a guess.

## 4. Report

```
<short id> — <Confirmed|Not reproduced>
Cause:   <one or two lines, file:line>
Test:    <path> — fails on <base sha>, passes on <head sha>
Fix:     <files changed, one line each>
PR:      <link, or "not opened: <why>">
Sentry:  left unresolved — resolve it when the fix is released
```

Never resolve, ignore or assign the issue in Sentry; tell the person when it can be resolved (usually once the release with the fix is out).
