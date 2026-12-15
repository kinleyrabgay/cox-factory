# Feature

**You own the design. Builders own the diff.** For 1–5 tasks in one goal; 6+ goes to `wayfinder.md`.

1. **Intake.** Issue, comments, linked designs and PRs, every file the person named.
2. **Scout.** One `cox-scout` per unrelated area, in parallel (max 3). Do not redo the scan yourself; the brief is your codebase context.
3. **Clarify.** Collect the scout's open questions plus anything the inputs leave unclear: numbered, max 5, each with a recommended default. A raw dump with nothing to anchor it: ⛔ ask them as a readback (`readback` skill), where the person confirms your understanding and answers in one reply. Anything else: no stop. Hand the questions to the planner; they are answered at step 5. Only a question whose answers lead to different plans (another data shape, other areas) is asked now, in one message.
4. **Plan** with `cox-planner`:
   - Name the data shape first: the types, the state machine or table that organizes the logic.
   - Agree the **seams** tests will use (highest existing seam first).
   - Phases: each names a file, its blueprint layer, the mirror file, and the AC it serves.
   - Test cases for every AC before any code. An AC with no test case is a planning bug.
   - `## Questions`: each open question with the default the plan was built on.
   - `## Waves`: which tasks run together (no file in common, none needs another's output), which wait, and which get a task review. One line on why this split is the smallest safe one. Shared state is split first and serialized only for real invariants.
5. **⛔ Approve.** The person reads one file, answers its questions and approves in one reply. "Just do it" keeps every default. A changed answer is a plan edit: re-plan only what it touches.
6. **Build wave by wave.** One fresh `cox-builder` per task; the tasks of a wave start together (max 3), per `../references/delegation.md`, "Build waves". Each slice: failing test at an agreed seam → minimal code → its checks. After each wave: all blueprint `commands` for the touched projects, one commit per task. The next wave starts only on green.
7. **Task review** only for the tasks `../references/fix-loop.md` names (the data-shape task, risky paths, a builder's concerns), with the fix loop. Tasks that build on a reviewed task wait for it to clear.
8. **Verify**, all started together on the frozen diff: `cox-qa` (manual and e2e cases on the blueprint surfaces, every test case status, a test-gap check against the ACs), the **final review**, and the **security** pass and **interrogate** when `risk.mjs` says so or complexity is H. A ruling may add a pass, never skip one it asked for.
9. **One fix wave** for everything verify found, then re-check only what the fixes touch.
10. **Docs** if the change needs them, then **ship**.

**Several repos.** In a workspace, steps 2–10 run over the repos the task touches: a scout per repo, one plan with `## Repos` and `## Contract`, the contract task built and reviewed first, proof against the provider running from this working tree, one PR per repo. Read `../references/workspace.md` before step 2.

**Reply:** what you built, the data shape you chose and why, deviations, rulings worth reading, open decisions. Use a table for design alternatives.
