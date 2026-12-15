# Review and fix loop

Read this again before every round.

## Review input

The `cox-reviewer` gets four things and nothing more:

1. The task brief file.
2. The builder's report.
3. The diff file: `git log --oneline <base>..HEAD; git diff --stat <base>..HEAD; git diff -U10 <base>..HEAD` written to one file. `<base>` is the sha recorded before the builder started.
4. The binding constraints: ACs for this task and the blueprint rule ids in play, copied verbatim.

It returns two verdicts, both required: **spec** (does it do what the task and ACs say, nothing more, nothing less) and **quality** (blueprint rules, tests at seams, simplicity, no dead code). Each finding has an id, a severity (Critical, Important, Minor), the rule or AC it breaks, and `file:line`.

## Which tasks get a task review

Every line of the branch is reviewed once, in the final review. A task review is an extra, earlier look, for the tasks where a late catch costs the most:

- the task that lands the **data shape** (the types, state machine, table or schema later tasks build on): a wrong shape found at the end means rebuilding every task on top of it;
- the task that lands a **contract between repos** in a workspace run (the schema, DTO, route or event another repo reads): every consumer is built on it;
- a task that touches the blueprint's `high_risk_paths` or `security_paths`;
- a task the plan marks `review: task` for another stated reason;
- a task whose builder reported `DONE_WITH_CONCERNS`, a deviation, or files changed outside the plan.

The planner marks the first four in `## Waves`; you add the last from the report. Any other task: read its report against the diff (`git diff --stat` and the `Ran:` lines; a report is not evidence), write `Task <n>: complete (… , final review)` in the ledger and go on. A ruling may add a task review; it may not drop one this list asks for.

Tasks later in the plan that depend on a reviewed task wait for its review to clear. Tasks that do not depend on it go on.

## The loop

Triggers on: spec ❌, any Critical or Important finding, or a "cannot verify from diff" item you confirm is a real gap.

| Round | Who fixes | Model |
|---|---|---|
| 1–2 | a fresh builder, given only the findings to fix | the builder's model (`models.builder`, else opus) |
| 3 | a fresh builder | one tier up (haiku → sonnet → opus); already opus: opus, with a brief that names the failed fixes |
| after 3 | nobody: park each open finding with a ruling | |

Each round:

1. Fresh builder fixes only the named findings. No other changes.
2. Fresh reviewer re-reviews **with the previous report and only this round's diff** (`git diff <sha before the fix>..HEAD`, plus the full file for each finding it must check). It first marks each prior finding `fixed` (cite `file:line`), `not fixed`, or `no longer applies`. A resolved comment or the builder saying "fixed" is not evidence; the code is.
3. Any `not fixed` → next round, skipping a fresh pass. All clear → one fresh pass for new findings **in this round's diff only**: the rest of the branch was already reviewed, and re-reading it costs as much as the first review.
4. Append the round to `.plans/<slug>/review.md`.

Minor findings never trigger a round by themselves. Batch them into the verify stage's fix wave.

## Breaker

The same finding `not fixed` twice in a row means the premise is wrong. Stop fixing. Write down the shared assumption behind the failed fixes and test it directly before another attempt.

## Verify

After the last wave is green and committed, every remaining check reads the same frozen code, so they run at the same time.

1. Freeze: record `HEAD`, write the diff file once (`git diff -U10 <run base>..HEAD`, with the log and stat on top), run `risk.mjs`.
2. Start together, in one message:
   - `cox-qa`: the full check set on the frozen code (`checks.mjs --out .plans/<slug>/evidence/checks.txt`: lint and types are usually `reused` from the last wave, the whole test suite and the build run now), proof on the blueprint surfaces, a status for every test case, the gap check;
   - the **final review**, one `cox-reviewer`: the whole branch against the plan, the ACs and the blueprint, plus the **intent** verdict: does the result solve what `brief.md` says? It gets `review.md`, so it knows what the task reviews already settled;
   - `cox-security`, when `risk.mjs` says `security`;
   - `cox-adversary` ×2–3, when `risk.mjs` says `adversary` or complexity is H.
3. None of them changes product code or tests: QA and the adversaries write only under `.plans/<slug>/evidence/` (each adversary in its own `evidence/adversary-<n>/`), the reviewer and the security pass write nothing. Only QA edits `plan.md` (test case statuses).
4. **A big diff gets two final reviewers.** Over about 600 changed lines (not counting `.plans/`, lockfiles and generated files), split the diff by area or wave into two files and start a reviewer on each, both with the full plan. Both return spec and quality for their half; the one that also gets the whole diff's stat and `brief.md` returns intent. A reviewer's attention per line is what catches things, and it thins out on a long diff.
5. **One fix wave.** Collect every result: QA fails, review findings, security findings, adversary findings. Drop duplicates. An intent ❌ goes back to the person as one question before any fix (the brief may need to change, not the code), unless the gap is plainly a build mistake. Then fresh builders fix the rest: one builder per group of findings that share files, groups with no files in common together (`delegation.md`, "Build waves").
6. **Re-check only what the fixes touch,** together:
   - the reviewer: the loop above, on the fix diff, with the previous report;
   - QA: the test cases whose code or tests the fix diff touches, and the full check set again (`checks.mjs`; the fixes changed the code, so it runs);
   - security: the fix diff, when it touches `security_paths` or fixed a security finding;
   - `risk.mjs` again: a pass it asks for only now runs now.
7. **Several repos:** freeze and diff each repo, run the providers from this working tree, and give the final reviewer every diff; it returns a fourth verdict, **contract**. Steps and what to do when a provider cannot run: `workspace.md`, "Verify across repos".
8. The loop's caps hold for the whole stage. Anything still open is parked with a ruling and listed in the PR under Tradeoffs.
