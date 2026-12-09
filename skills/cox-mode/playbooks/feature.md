# Feature

**You own the design. Builders own the diff.** For 1–5 tasks in one goal; 6+ goes to `wayfinder.md`.

1. **Intake.** Issue, comments, linked designs and PRs, every file the person named.
2. **Scout.** One `cox-scout` per unrelated area, in parallel (max 3). Do not redo the scan yourself; the brief is your codebase context.
3. **⛔ Clarify.** The scout's open questions plus anything the inputs leave unclear For a raw dump with nothing to anchor it, ask them as a readback (`readback` skill): the person confirms your understanding and answers the questions in one reply. Ask once: numbered, max 5, each with a recommended default. If the person says "just do it", record each default under Assumptions.
4. **Plan** with `cox-planner`:
   - Name the data shape first: the types, the state machine or table that organizes the logic.
   - Agree the **seams** tests will use (highest existing seam first).
   - Phases: each names a file, its blueprint layer, the mirror file, and the AC it serves.
   - Test cases for every AC before any code. An AC with no test case is a planning bug.
   - Throughput check, four lines: blocking first steps · independent workstreams · shared state (split it, serialize only for real invariants) · why this decomposition is the smallest safe one.
5. **⛔ Approve.** The person reads one file.
6. **Build in slices.** One fresh `cox-builder` per task. Each slice: failing test at an agreed seam → minimal code → blueprint `commands` for the touched projects → commit. Move on only when green.
7. **Task review** after each task (fix loop).
8. **Proof** with `cox-qa`: run manual and e2e cases on the blueprint surfaces, set every test case status, run a test-gap check against the ACs.
9. **Security** pass when `risk.mjs` says `security`. **Interrogate** when it says `adversary`, or complexity is H. A ruling may add either pass, never skip one it asked for.
10. **Final review**, then **ship**.

**Reply:** what you built, the data shape you chose and why, deviations, rulings worth reading, open decisions. Use a table for design alternatives.
