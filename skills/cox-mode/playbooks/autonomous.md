# Autonomous

A long run without the person. You own the exit condition.

1. **Write the exit condition** as a checkable predicate before the first step (all tests green, repro fixed, N PRs merge-ready, metric under target). Show it to the person if they are present; otherwise record it at the top of `.plans/<slug>/plan.md`.
2. **Wake on events** where possible (CI finished, PR updated) with a long heartbeat as backup; otherwise a fixed interval sized to when re-checking is worth it.
3. **Each iteration:** the smallest change the evidence justifies → verify against the predicate → commit if it moved, discard if it did not.
4. **Discoveries that serve the goal are yours:** a broken script, a flaky verifier, a related bug. Fix them in their own PR, then return to the predicate.
5. **Checkpoint** every iteration in `.plans/<slug>/decisions.md`: what changed, whether the predicate moved.
6. **Stop** when the predicate holds, or at a real dead end (report it, do not spin). A plateau is not a stop: change approach. Never relax the predicate to declare victory.
7. The four stops in `SKILL.md` still apply. An overnight run ends at merge-ready, not merged.

**Reply:** exit condition, iterations, what landed, what was discarded, final state.
