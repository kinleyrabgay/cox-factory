# Decisions: smoke-format-duration

- Ruling: hours keep zero minutes (`2h 0m`, not `2h`): same as oversight.ts. Cost if wrong: one-line change plus test update.
- Ruling: round instead of floor (999ms → `1s`, 3_599_999ms → `1h 0m`): same as oversight.ts, so a later migration doesn't change any output.
- Ruling: non-finite (NaN, ±Infinity) and negative → `–`: oversight.ts would print `NaNs` / `-5s`.
- Ruling (lead, T-3): editing `web/lib/shared.ts` is approved as a 4th file. The web shim must mirror `src/shared/index.ts` (enforced by `test/web-shared-shim.test.ts`), so it now re-exports `"../../src/shared/duration"` after the `text` line. Cost if wrong: one-line revert.
- Ruling (lead): no goal id for this smoke run, so the plan folder is `.plan/smoke-format-duration/` instead of `.plan/<goalId>-format-duration/`.
