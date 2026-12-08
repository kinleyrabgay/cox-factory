# Review: smoke-format-duration (T-1, T-3), round 1

Reviewer: reviewer, 2026-12-08. Base: HEAD 2be78b9 (working tree, nothing committed).
Files reviewed: src/shared/duration.ts (new), src/shared/index.ts (+1), web/lib/shared.ts (+1), test/shared-duration.test.ts (new).
Human's files (src/cli/tui/*, test/cli-tui.test.ts, README.md, CHANGELOG.md, assets/brand/*) were out of scope and not reviewed.

```
Spec:     ✅  The T-1 approach and expected-values table match exactly. All 3 decisions.md rulings are implemented. T-3 shim line matches the file's style.
Quality:  ✅  Pure, no imports, the style matches text.ts, the tests assert literal values. Minor test gaps only.
Intent:   ✅  Smoke run produced a small helper with evidence at each step (brief.md is rebuilt from T-1, see R5).
Prior:    none (first round)
Verdict:  APPROVE
```

## Checks
- **Spec vs T-1:** duration.ts:1-8 is the T-1 approach character for character. The JSDoc carries the added "–" clause. The en dash is U+2013.
- **decisions.md:** `2h 0m` kept. Rounding matches oversight.ts:18-24 (the only difference is the new guard). NaN/±Infinity/negative → `–`. Probed `-Infinity → –` and `-0 → 0s`.
- **Purity / web bundle:** duration.ts has 0 imports and no globals beyond `Number`/`Math`. Re-exported from src/shared/index.ts:6 (`.js`) and web/lib/shared.ts:10 (extensionless, after `text`, as T-3 asked). `test/web-shared-shim.test.ts` passes: evidence/qa-rerun-vitest-full.txt reports exit=0, 54/586.
- **Style vs text.ts:** named `export function` with a one-line JSDoc, single quotes, 2-space indent, no default export. Consistent.
- **Tests:** they assert literal expected strings, not recomputed values, so they are not tautological. The re-export test checks identity (`toBe(formatDuration)`), which is meaningful. Every value in the AC table is covered.
- **Blueprint rules:** the repo has no `.cox/blueprint/blueprint.yaml` (BLUEPRINT_DIR in src/core/blueprint/blueprint.ts:14), so there are no rule ids to cite. Nothing here touches a protected path.
- **Evidence:** vitest.txt, tsc.txt, t3-*.txt and qa-rerun-*.txt are present. The full suite and both typechecks show exit 0.

## Findings
- R1 [minor] AC-2 / boundaries test/shared-duration.test.ts:10-18 — the seconds→minutes crossover isn't pinned. 59_499 → `59s` is the low side, but nothing asserts 59_500 → `1m` (probed: correct). 60_000 is not a boundary. The same applies to minutes→hours: 3_569_999 vs 3_570_000 (59.5m). Fix: add `[59_500, '1m']`. Optionally add a case just under 59.5m that should print `59m`, for example `[3_569_000, '59m']`.
- R2 [minor] decisions.md ruling 3 test/shared-duration.test.ts:6 — the ruling says "±Infinity", but only `Infinity` is tested. Fix: add `-Infinity` to the `it.each` list (behaviour already correct, probed).
- R3 [minor] src/shared/duration.ts:4-6 — double rounding (round to seconds, then to minutes) can overshoot. 149_500 ms (2.49 min) prints `3m`. This is inherited on purpose from oversight.ts so a later migration doesn't change output (decisions.md ruling 2), so it's not a defect for this task. Fix: none now. When the duplicates are migrated, consider `Math.round(ms / 60_000)` for the minute branch, and log it as a ruling because it changes output.
- R4 [nit] test/shared-duration.test.ts:18 — `%i` truncates the name, which is harmless for these integer inputs. Fix: none.
- R5 [nit] brief.md — it is rebuilt and labelled as such, not the human's wording. Fix: the human pastes the original goal text if they have it.

## Noticed (outside scope)
- `git status` now also shows `M src/cli/tui/state.ts` and `?? src/cli/tui/prefs.ts`, which weren't in the session's starting snapshot. QA's stat (evidence/qa-rerun-statets.txt) shows the human's TUI work timeline, and T-1 already lists prefs.ts as the human's file. Neither diff touches them. No action needed, but the human may want to confirm.
- Duplicate formatters left for later migration: src/cli/commands/oversight.ts:18 `duration`, web/features/insights/lib/format.ts `duration`, web/features/chat/components/activity-fold.tsx `formatElapsed`.

Cannot verify from diff: none.
