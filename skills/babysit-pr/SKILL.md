---
name: babysit-pr
description: Drive one or more of your pull requests to merge-ready - CI green, review threads answered, up to date with the base, no conflicts - fixing what blocks each one with fresh evidence after every push. Never merges unless told to, never force-pushes a shared branch. Use for "babysit my PR", "get this PR green", "address the review comments".
argument-hint: '[PR links, o/r#n or #n; blank = your open PRs on this branch]'
disable-model-invocation: true
---

# Babysit a PR

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

Merge-ready, not merged: merging is the person's call unless they said otherwise in so many words.

1. **Exit condition** per PR: CI green, no unresolved review threads, up to date with the base branch, no conflicts.
2. **Read the state:** `gh pr checks <n>`, `gh pr view <n> --json reviewDecision,mergeable,reviews,comments`, the review threads.
3. **For each blocker:**
   - **Conflict:** rebase or merge the base per the blueprint's `git` rules, then rerun the blueprint `commands`.
   - **Review comment:** judge it on its merits. Fix it, or reply with the reason you did not. Resolve only threads you actually addressed.
   - **CI failure:** reproduce it locally and find the cause. A flaky test is a bug: fix the race or file it. Never rerun until green and call it fixed.
4. **Re-verify after every push.** Each change gets fresh evidence (the command and its result).
5. **Final gate, every time:** a PR that GitHub calls mergeable can still break once it meets the current base (a type or test that only fails against changes merged since). Before calling it ready: `git fetch`, check out the PR's head, merge the latest base into a throwaway local state (`git merge --no-commit --no-ff origin/<base>`, then `git merge --abort` after), run the blueprint's lint, types and test commands there, and report the result. Ready only if they pass on the merged state; if they fail, that is a blocker to fix like any other.
6. Out-of-scope fixes found along the way go in their own PR.
7. Never force-push a branch other people use; `--force-with-lease` on your own branch only. Never weaken the exit condition (skipping tests, disabling checks).

**Reply:** each PR with its state against the exit condition, what you changed, and what still needs the person.
