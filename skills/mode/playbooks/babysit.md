# Babysit

Drive one or more PRs to merge-ready. Merge-ready, not merged: merging is the person's call unless they said otherwise in so many words.

1. **Exit condition** per PR: CI green, no unresolved review threads, up to date with base, no conflicts, and the blueprint checks pass on the PR merged with the latest base (the final gate in `../../babysit-pr/SKILL.md`).
2. **Read state:** CI runs, review comments, mergeability.
3. **For each blocker:**
   - Conflict: rebase or merge base per the blueprint's git rules; re-run commands.
   - Review comment: judge it on its merits. Fix, or reply with the reason you did not. Resolve only what you addressed.
   - CI failure: reproduce locally, find the cause. A flaky test is a bug: fix the race or file it; never retry until green and call it fixed.
4. **Re-verify after every push.** Each change gets fresh evidence.
5. Out-of-scope fixes found along the way go in their own PR.
6. Never force-push a branch other people use. Never weaken the exit condition.

**Reply:** each PR with its state against the exit condition, what you changed, what still needs the person.
