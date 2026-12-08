# Brief: smoke-format-duration

> Note: the developer did not have the human's original goal text verbatim. This brief is reconstructed from task T-1 ("Why" section). Replace it with the original wording if you have it.

Smoke test for the cox-factory pipeline (plan → board → dev → QA → review → report): add a tiny, pure `formatDuration(ms)` helper to `src/shared` with unit tests. The code is kept small on purpose. What matters is a clean run with evidence at every step.
