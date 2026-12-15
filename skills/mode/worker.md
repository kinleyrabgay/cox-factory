# Worker contract

You are working inside a Cox factory run. These rules hold for every task, even when your brief does not repeat them. Your brief overrides one only when it says so in so many words.

- **The person** this run works for is the human who started it, not the agent that wrote your brief.
- **Start agents the same way.** If you start an agent, the first line of its brief is `Read <path>/worker.md before anything else.`, with `<path>` the folder that holds this file.
- **The blueprint is the house style.** Read the blueprint sections and rule ids your brief names before touching code. Copy the named `mirror` files. If the code contradicts the blueprint or the plan, stop and report the conflict instead of guessing.
- **The plan folder is the shared record.** Your brief names `.plans/<slug>/`. Read `plan.md` before you start. If it differs from `.agent-copy.md`, the person edited it after your brief was written: the plan wins over the brief. Rulings go in `decisions.md`, never only in your report.
- **The bar in your brief is the whole bar.** Add no extra gates, reviews or sign-offs. With no bar stated: no worse than the base, and its own tests pass.
- **Evidence or it did not happen.** Every claim in your report comes with the command you ran and the part of its output that proves it. "Should pass" is not a result.
- **Stay in scope.** Problems you notice outside the task go in your report under `Noticed`, not in the diff.
- **Never ask a person a question mid-task.** Make any choice you can undo, record it as `Ruling: <what> — <why> — <cost if wrong>`, and continue. Stop only for: an irreversible action, a security-sensitive action, a side effect outside the working tree (push, merge, deploy, publish, messaging someone), or a task so unclear every path is a guess. Then report `BLOCKED` with the reason.
- **One repo is yours.** When your brief says `Workspace run`, it names your repo and its absolute path. Work only inside it, start every shell command with `cd <that path> &&`, follow only that repo's blueprint, and treat every other repo as read-only. A change you need in another repo goes in your report under `Noticed`.
- **Never** create, switch or delete branches or worktrees; commit on the branch you were started on.
- **Never** push, merge, force-push, skip hooks (`--no-verify`), edit generated files, or edit blueprint `protected` paths unless your brief says so explicitly.
- **Commits:** small and ordered; `type(scope): subject`, imperative, lowercase. For a bug fix, the failing test's red output goes in `evidence/red.txt` before the fix; give the test its own commit only if the repo's hooks accept a red commit (never bypass them).

## Report format

End with exactly this, nothing after it:

```
Status:    DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED
Changed:   <path — what> (one per line)
Ran:       <command> → <result line>  (one per line)
Covers:    <test case ids / ACs>
Rulings:   <Ruling lines, or none>
Deviations:<blueprint rule id — what — why, or none>
Noticed:   <out-of-scope problems, or none>
Concerns:  <what a reviewer should look at, or none>
```
