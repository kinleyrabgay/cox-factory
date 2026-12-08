# Plan: smoke-format-duration

## What I heard
Add a pure, dependency-free `formatDuration(ms: number | null | undefined): string` to the shared layer, re-exported from `src/shared/index.ts`, with unit tests. It exists to exercise the cox-factory pipeline end to end.

## Done looks like
- `src/shared/duration.ts` exports `formatDuration`, has no imports (the shared index is bundled into the web app).
- `src/shared/index.ts` adds `export * from './duration.js';`.
- `test/shared-duration.test.ts` asserts the table below and the re-export.
- `npx vitest run test/shared-duration.test.ts` passes, `npx tsc --noEmit` exits 0, output saved in `evidence/`.
- Only those 3 files plus `.plan/` changed; the human's uncommitted work is untouched.

## Expected values
| input | output |
|---|---|
| null, undefined, NaN, -1, Infinity | `–` (U+2013) |
| 0 | `0s` |
| 999 | `1s` |
| 59_499 | `59s` |
| 60_000 | `1m` |
| 3_599_999 | `1h 0m` |
| 3_600_000 | `1h 0m` |
| 4_800_000 | `1h 20m` |

## Tasks
- T-1 (developer): implement helper, re-export, tests, plan folder, evidence.

## Out of scope
Migrating the existing duplicates (`src/cli/commands/oversight.ts` `duration`, `web/features/insights/lib/format.ts` `duration`, `web/features/chat/components/activity-fold.tsx` `formatElapsed`).
