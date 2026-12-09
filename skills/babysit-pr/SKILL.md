---
name: babysit-pr
description: Drive one or more of your pull requests to merge-ready - CI green, review threads answered, up to date with the base, no conflicts - fixing what blocks each one with fresh evidence after every push. Never merges unless told to, never force-pushes a shared branch. Use for "babysit my PR", "get this PR green", "address the review comments".
argument-hint: '[PR links, o/r#n or #n; blank = your open PRs on this branch]'
---

# Babysit a PR

Merge-ready, not merged: merging is the person's call unless they said otherwise in so many words.

1. **Exit condition** per PR: CI green, no unresolved review threads, up to date with the base branch, no conflicts.
2. **Read the state:** `gh pr checks <n>`, `gh pr view <n> --json reviewDecision,mergeable,reviews,comments`, the review threads.
3. **For each blocker:**
   - **Conflict:** rebase or merge the base per the blueprint's `git` rules, then rerun the blueprint `commands`.
   - **Review comment:** judge it on its merits. Fix it, or reply with the reason you did not. Resolve only threads you actually addressed.
   - **CI failure:** reproduce it locally and find the cause. A flaky test is a bug: fix the race or file it. Never rerun until green and call it fixed.
4. **Re-verify after every push.** Each change gets fresh evidence (the command and its result).
5. Out-of-scope fixes found along the way go in their own PR.
6. Never force-push a branch other people use; `--force-with-lease` on your own branch only. Never weaken the exit condition (skipping tests, disabling checks).

**Reply:** each PR with its state against the exit condition, what you changed, and what still needs the person.
