# Bug fix

**A fix without a proven cause is a guess, and guesses do not ship.** Every shipped line traces to runtime evidence.

1. **Pin the symptom.** Read the issue or error event: expected vs actual, where, who, how often, since when, release. Check earlier folders in `.plan/` for the same area.
2. **Scout** if the area is unfamiliar. Follow the data path the blueprint's ARCHITECTURE describes (for example component → state → service → API → schema), citing `file:line`.
3. **Clarify** only if the symptom itself is unclear. Usually skip with one line.
4. **Reproduce it yourself** on the blueprint surface where the bug lives: a failing test is best; otherwise drive the app, the API or the CLI. If it does not fire, tighten conditions (data volume, timing, flags, roles) or add instrumentation until it does. Ask the person only with a specific reason the surface cannot be reached, after driving it as far as it goes.
5. **Narrow the cause.** List hypotheses. Each pass, run the check that eliminates the most of them. Use history for regressions: `git log -S '<symbol>'`, `git blame -L`, and `git bisect run <repro>` between a good and a bad release. When state is unclear, add logging and read it as the code runs.
6. **Confirm the mechanism** with runtime evidence. Mark the root cause `Confirmed` (repro + evidence) or `Likely` (code-path argument). Never present `Likely` as `Confirmed`.
7. **Sibling scan.** The same mistake in sibling flows (create vs edit, list vs detail, other platforms). Include or file each one.
8. **Plan** in `.plan/<slug>/plan.md`, with this after Goal:
   ```
   ## Root cause
   Symptom: … · Cause: `file:line` — … · Status: Confirmed | Likely
   Evidence: <failing test or trace>
   Same bug elsewhere: <paths checked>
   ```
   TC1 is the regression test. For a 1–2 file fix with a confirmed cause, no plan approval gate is needed; otherwise ⛔ approve.
9. **Build.** The failing test commits first; the fix lands on top. Smallest change the evidence justifies.
10. **Verify on the same surface.** The original repro now passes. Unit tests show branch behavior, not that the bug is gone.
11. **Review** (fix loop), then **security** and **interrogate** when `risk.mjs` says so (never skipped on judgement), then **ship**.

## Fast lane

Most bugs are small. When the cause is **Confirmed** after step 6 and the fix stays in one area, take the fast lane: the steps that catch real problems stay, the agents that only add context don't.

- Write `plan.md` short: Goal, Root cause, the test cases. No planner agent; you write it.
- Build it yourself: regression test first (committed), then the fix. No builder agent.
- Run the blueprint `commands` for the touched project yourself and save the output to `evidence/`. No QA agent.
- Run `node <cox-mode folder>/risk.mjs <base>`. If it says `fastLane: false` (too many files or lines, or money, auth or data-loss code), leave the fast lane: start a fresh builder for anything left and run the full pipeline from Review.
- **Review stays.** One fresh `cox-reviewer` with spec, quality and intent verdicts, at most 2 rounds. This is the step that catches broken architecture rules, so it is never skipped.
- Security and adversary passes run when `risk.mjs` says so, as always.

Say `bug-fix · fast lane` in the route line.

**Reply:** what was broken, root cause with status, the fix, how you verified. Paste failing-then-passing output verbatim.

**Dead end:** if it will not reproduce after reasonable attempts, stop and report what you tried, what you ruled out and what would let you continue. Do not ship a speculative fix.
