# Perf

Improve a measured number against a target. No number, no claim.

1. **Define the metric and target** (load time, p95 latency, memory, frame time, bundle size) and the **method**: environment, data size, cache state, runs.
2. **Baseline:** median of at least 3 runs with that method. Write the script that measures it, so every later number is comparable.
3. **Profile** before guessing: trace, profiler, query log, bundle analyzer.
4. **Hypotheses** ranked by expected gain.
5. **One change at a time:** before and after, same method. Keep a change only if it beats noise; revert the rest. One commit per kept win.
6. Stop when the target is met, or report the plateau with what was tried.
7. **Explain the number:** tie every gain to its cause.
8. Review (behavior must not change), ship with a before/after table.
