---
name: debug
description: Find the real cause of a bug before fixing it - pin the symptom, reproduce it on the surface where it lives, narrow hypotheses with evidence (tests, logs, git history, bisect), confirm the mechanism, scan sibling flows, then land a failing test and the smallest fix. Use for bug reports, errors, regressions and flaky behavior.
argument-hint: '[the bug, error, stack trace or issue link]'
---

# Debug

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

**A fix without a proven cause is a guess, and guesses do not ship.** Every line you ship traces to runtime evidence.

1. **Pin the symptom.** Expected vs actual, where, who, how often, since when, which release. Check earlier `.plans/` folders for the same area.
2. **Follow the data path** the blueprint's ARCHITECTURE describes (for example component → state → service → API → schema), citing `file:line`.
3. **Reproduce it yourself** on the surface where the bug lives: a failing test is best; otherwise drive the app, the API or the CLI. If it does not fire, tighten conditions (data volume, timing, flags, roles) or add instrumentation until it does. Ask the person only with a specific reason the surface cannot be reached.
4. **Narrow the cause.** List hypotheses. Each pass, run the check that eliminates the most of them. For regressions: `git log -S '<symbol>'`, `git blame -L`, `git bisect run <repro>` between a good and a bad release. When state is unclear, add logging and read it as the code runs.
5. **Confirm the mechanism** with runtime evidence. Mark the root cause `Confirmed` (repro + evidence) or `Likely` (code-path argument). Never present `Likely` as `Confirmed`.
6. **Sibling scan.** The same mistake in sibling flows (create vs edit, list vs detail, other platforms). Fix or file each one.
7. **Fix.** The failing test runs red first (output saved as evidence; its own commit only if the repo's hooks accept a red commit); the fix lands on top. Smallest change the evidence justifies (see the `build-slice` skill).
8. **Verify on the same surface.** The original repro now passes. Unit tests show branch behavior, not that the bug is gone.

Write the cause down (plan or task log):

```
Symptom: … · Cause: `file:line` — … · Status: Confirmed | Likely
Evidence: <failing test or trace>
Same bug elsewhere: <paths checked>
```

**Dead end:** if it will not reproduce after reasonable attempts, stop and report what you tried, what you ruled out and what would let you continue. Do not ship a speculative fix.
