# Resume a run that stopped

A run can stop before it ships: a rate limit, a crash, a closed terminal, a laptop lid. Nothing is lost, because the run's state is on disk: the plan folder says what was decided and which tasks are complete, and git has the code. `resume.mjs` reads both and says where the run stands. You never restart from the top.

## When

`node <mode skill folder>/resume.mjs` (step 0 of a run) lists the unfinished runs on this branch. Each has a `stage` and a `next` line.

- The request is "continue", "resume", "carry on", or names the same goal or issue as a listed run: resume that run. Say so in the route line: `cox:mode · resume · .plans/<slug>/ · at build, wave 2`.
- The request is other work: say in one line that `.plans/<slug>/` is unfinished, and do what was asked. Do not touch the unfinished run's files.
- Two listed runs could match: ask which, once.

A resumed run has no new plan stop. The plan was approved already, unless `stage` is `approve`.

## First, read the record again

Your memory of the run is gone or partial. Before anything else:

1. `plan.md`, `brief.md`, `decisions.md` (every ruling still holds), the last section of `review.md`, and `evidence/timing.txt`.
2. The edit check: `edited: true` means the person changed `plan.md` after the factory last wrote it. Treat the difference as new instructions (`plan-folder.md`, "Your edits win").
3. `git log --oneline <plan base>..HEAD` and `git status --short`: the commits are the tasks that landed; the uncommitted files are what the interruption left behind.
4. The playbook the plan names, and `delegation.md` and `fix-loop.md` before starting any agent.

Write one line in `decisions.md`: `Resumed: at <stage> — <what was found on disk>`.

## What counts as done

| On disk | Means |
|---|---|
| `Task <n>: complete (commits a..b, …)` in the ledger, and those commits exist | built, and reviewed if it owed a task review. Never build it again. |
| A task's files are committed, with no ledger line | built, not confirmed. Run the wave's checks (`checks.mjs`), read the diff against the task, start the task review if it owes one, then write the ledger line. |
| Uncommitted changes in a task's files | an interrupted builder. See below. |
| A test case with status `pass` and its evidence file present | proven, as long as no commit after the evidence touched its code. Otherwise prove it again. |
| A review round in `review.md` | counts toward the fix loop's caps. Round 2 before the stop is still round 2. |
| An evidence file with no result in it (empty, cut off mid-line) | nothing. Delete it and run its step again. |

## By stage

- **approve:** show the plan and its questions again, and wait.
- **build:** start at the wave `resume.mjs` names, with only its incomplete tasks. Waves before it are done.
  - **An interrupted builder's files.** For each incomplete task with uncommitted changes in its files: start a fresh builder for that task, and add to its brief, word for word: `An earlier builder was interrupted while working on this task. Its uncommitted changes are in your files. Read git diff -- <files> first. Keep what is correct and tested, finish what is missing, redo what is wrong. Do not assume any of it works.` Never commit an interrupted builder's work unread, and never `git checkout`, `restore` or `stash` it away: it may hold most of the task.
  - Uncommitted changes in files no incomplete task names: do not guess. Show the person the list and ask once: keep, or leave alone.
- **verify:** the frozen diff may be stale. Freeze again (`fix-loop.md`, "Verify", step 1) and compare `checks.mjs --tree` with the code the earlier results were made on. A pass that finished, on the same code, with its result written (QA's statuses and evidence, a review round in `review.md`, `evidence/adversary-<n>/`): keep. Every other pass starts again, all together.
- **fix wave:** findings already recorded in `review.md` and the QA report stand. Fix what is still open, then the scoped re-check.
- **ship:** run the checks (`checks.mjs` reuses what already passed on this code), then `pr-body.md`. `gh pr view` says whether the PR was already opened: an open PR is updated, never duplicated. A push that may or may not have gone through: `git status -sb` shows whether the branch is ahead of its remote.

## Short runs

`/cox:lite` and the bug-fix fast lane keep only `plan.md` and `evidence/`. `resume.mjs` lists them while their plan folder is uncommitted, and reads the stage from which evidence files exist (`red.txt`, `checks.txt`, `risk.json`, `diff.patch`). You built the code yourself and do not remember it: read the whole diff since the plan's `Base:` before changing anything. A fast-lane run that stopped before its cause was `Confirmed` starts again at the repro.

## Several repos

In a workspace the plan folder is in the workspace folder, which may not be a git repo, so `resume.mjs` reports the plan and the ledger but no git facts. Run `workspace.mjs` for each repo's branch and uncommitted count, and apply the rules above per repo. A consumer task is complete only when the contract task it builds on is.

## Agent teams

Teammates from before the stop are gone or idle. `/resume` does not bring them back. Shut down any pane that is still there, and start fresh agents.
