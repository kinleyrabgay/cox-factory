# Review and fix loop

Read this again before every round.

## Review input

The `cox-reviewer` gets four things and nothing more:

1. The task brief file.
2. The builder's report.
3. The diff file: `git log --oneline <base>..HEAD; git diff --stat <base>..HEAD; git diff -U10 <base>..HEAD` written to one file. `<base>` is the sha recorded before the builder started.
4. The binding constraints: ACs for this task and the blueprint rule ids in play, copied verbatim.

It returns two verdicts, both required: **spec** (does it do what the task and ACs say, nothing more, nothing less) and **quality** (blueprint rules, tests at seams, simplicity, no dead code). Each finding has an id, a severity (Critical, Important, Minor), the rule or AC it breaks, and `file:line`.

## The loop

Triggers on: spec ❌, any Critical or Important finding, or a "cannot verify from diff" item you confirm is a real gap.

| Round | Who fixes | Model |
|---|---|---|
| 1–3 | a fresh builder, given only the findings to fix | the builder's model (`models.builder`, else opus) |
| 4–5 | a fresh builder | one tier up (haiku → sonnet → opus); already opus: opus, with a brief that names the failed fixes |
| after 5 | nobody: park each open finding with a ruling | |

Each round:

1. Fresh builder fixes only the named findings. No other changes.
2. Fresh reviewer re-reviews **with the previous report and only this round's diff** (`git diff <sha before the fix>..HEAD`, plus the full file for each finding it must check). It first marks each prior finding `fixed` (cite `file:line`), `not fixed`, or `no longer applies`. A resolved comment or the builder saying "fixed" is not evidence; the code is.
3. Any `not fixed` → next round, skipping a fresh pass. All clear → one fresh pass for new findings **in this round's diff only**: the rest of the branch was already reviewed, and re-reading it costs as much as the first review.
4. Append the round to `.plans/<slug>/review.md`.

Minor findings never trigger a round by themselves. Batch them into the final review's single fix wave.

## Breaker

The same finding `not fixed` twice in a row means the premise is wrong. Stop fixing. Write down the shared assumption behind the failed fixes and test it directly before another attempt.

## Final review

After the last task: one whole-branch review against the plan, the ACs and the blueprint, plus the **intent** verdict: does the result solve what `brief.md` says? An intent ❌ goes back to the person as one question before any fix (the brief may need to change, not the code), unless the gap is plainly a build mistake. One fix wave. Anything left is parked with a ruling and listed in the PR under Tradeoffs.
