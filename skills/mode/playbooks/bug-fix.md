# Bug fix

**A fix without a proven cause is a guess, and guesses do not ship.** Every shipped line traces to runtime evidence.

1. **Pin the symptom.** Read the issue or error event: expected vs actual, where, who, how often, since when, release. Check earlier folders in `.plans/` for the same area.
2. **Scout** if the area is unfamiliar. Follow the data path the blueprint's ARCHITECTURE describes (for example component → state → service → API → schema), citing `file:line`.
3. **Clarify** only if the symptom itself is unclear. Usually skip with one line.
4. **Reproduce it yourself** on the blueprint surface where the bug lives: a failing test is best; otherwise drive the app, the API or the CLI. If it does not fire, tighten conditions (data volume, timing, flags, roles) or add instrumentation until it does. Ask the person only with a specific reason the surface cannot be reached, after driving it as far as it goes.
5. **Narrow the cause.** List hypotheses. Each pass, run the check that eliminates the most of them. Use history for regressions: `git log -S '<symbol>'`, `git blame -L`, and `git bisect run <repro>` between a good and a bad release. When state is unclear, add logging and read it as the code runs.
6. **Confirm the mechanism** with runtime evidence. Mark the root cause `Confirmed` (repro + evidence) or `Likely` (code-path argument). Never present `Likely` as `Confirmed`.
7. **Sibling scan.** The same mistake in sibling flows (create vs edit, list vs detail, other platforms). Include or file each one.
8. **Plan** in `.plans/<slug>/plan.md`, with this after Goal:
   ```
   ## Root cause
   Symptom: … · Cause: `file:line` — … · Status: Confirmed | Likely
   Evidence: <failing test or trace>
   Same bug elsewhere: <paths checked>
   ```
   TC1 is the regression test. For a 1–2 file fix with a confirmed cause, no plan approval gate is needed; otherwise ⛔ approve.
9. **Build.** The failing test runs red first (output in `evidence/red.txt`); the fix lands on top. Commit the test on its own only if the repo's hooks accept a red commit. Smallest change the evidence justifies.
10. **Verify on the same surface.** The original repro now passes. Unit tests show branch behavior, not that the bug is gone.
11. **Review**, plus **security** and **interrogate** when `risk.mjs` says so (never skipped on judgement), all started together on the same diff; one fix wave for what they find (`../references/fix-loop.md`, "Verify"), then **ship**.

**Several repos.** In a workspace, follow the data path across repos: the symptom shows in one repo and the cause may sit in another (`../references/workspace.md`). Reproduce where the symptom is, confirm the cause where it is, and fix it there; a fix that changes what crosses between repos is a contract change, planned and proven as one. The fast lane is for a cause and fix inside one repo.

## Fast lane

Most bugs are small. When the symptom is clear and points at one area, say `bug-fix · fast lane` in the route line and keep the run lean from the start: no scout, planner, builder or QA agents. The steps that catch real problems stay (reproduce, confirmed cause, red test, blueprint checks, independent review, every pass `risk.mjs` asks for); the paperwork and the agents that only add context go. If the cause is only `Likely` after step 6, or the fix spreads past one area, leave the fast lane and say so.

**Read nothing else.** This section, the blueprint and the code are all the fast lane needs. Don't open `references/` files, `risk.mjs`'s source or other playbooks; every brief you need is written out below.

- **Red first.** Write the regression test, run it, and save the failing output to `.plans/<slug>/evidence/red.txt`: that file is the red proof. Then the smallest fix. Do **not** commit the failing test on its own: pre-commit hooks (lint, tests, arch checks) reject a red commit, and working around them costs more than the fix.
- **Checks in one call.** `node <mode skill folder>/checks.mjs --out .plans/<slug>/evidence/checks.txt` runs every blueprint check and prints one result per command; a command that already passed on exactly this code is `reused`. No blueprint: `{ cmd1; cmd2; …; } > .plans/<slug>/evidence/checks.txt 2>&1` with the stack preset's commands. A failure or warning in a file you did not touch is existing debt: note it in one line and move on, don't investigate it.
- **Risk.** Run `node <mode skill folder>/risk.mjs <base> > .plans/<slug>/evidence/risk.json` (it already leaves out `.plans/` and docs; trust its output). `fastLane: false` (too many files or lines, or money, auth or data-loss code) → leave the fast lane: run the full pipeline from Review. `security` / `adversary: true` → those passes run, as always; their findings come back to you to fix.
- **Review stays.** `git diff <base> > .plans/<slug>/evidence/diff.patch`, then one fresh `cox-reviewer`, briefed with exactly: `Read <mode skill folder>/worker.md first. Method: <plugin>/skills/review/SKILL.md. Final review: spec, quality and intent verdicts.` + the goal, the root cause, the ACs, the rule ids in play and the diff file. It is the step that catches broken architecture rules, so it is never skipped. If `echo "${CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS:-0}"` prints `1`, name it `reviewer-r1` (and any security or adversary agent `security`, `adversary-1`) so it opens in its own pane, and shut it down (`SendMessage` `{"type": "shutdown_request"}`) once you have read its findings. Pass `model`: the blueprint's `models.reviewer` (or `security`, `adversary`), else opus. Fix its findings yourself and run the checks again in one call.
- **Round 2 only for what a fix can get wrong:** a Critical finding, spec ❌ or intent ❌. It gets the round-1 report and only the fix diff (`git diff <sha before the fixes>`). Important and Minor findings: fix them, prove each fix with a test or the re-run checks, and list them in the reply as `fixed: <id> <file:line>`. Never more than 2 rounds.
- **Lean plan folder.** Only `.plans/<slug>/plan.md` and `evidence/` (`red.txt`, `checks.txt`, `risk.json`, `diff.patch`). No `brief.md`, `decisions.md`, `review.md` or `.agent-copy.md`. Rulings and parked findings go under `## Rulings` in `plan.md`. Write `plan.md` **once**, at ship:
  ```
  # Fix: <title>
  Goal: <one sentence> · Base: <sha> · Playbook: bug-fix · fast lane
  ## Root cause
  Symptom: … · Cause: `file:line` — … · Status: Confirmed
  Same bug elsewhere: <paths checked>
  ## Acceptance criteria
  AC1 …
  ## Test cases
  TC1 (AC1) regression: <given / when / then> — red → green
  ## Review
  Round 1: spec ✅|❌ · quality ✅|❌ · intent ✅|❌ · fixed: <ids>
  ## Rulings
  ```
- **Ship in one call:** write `plan.md`, `git add` test + fix + `.plans/<slug>/`, and commit. A pre-commit hook that fails for a reason outside the change (a missing ref, tooling) is reported in the reply, not worked around.

**Reply:** what was broken, root cause with status, the fix, how you verified. Paste failing-then-passing output verbatim.

**Dead end:** if it will not reproduce after reasonable attempts, stop and report what you tried, what you ruled out and what would let you continue. Do not ship a speculative fix.
