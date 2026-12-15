# Ship

## Before the PR

1. Run the full check set: `node <mode skill folder>/checks.mjs --out .plans/<slug>/evidence/ship-checks.txt` (lint, types, test, build; it keeps going after a failure so the report is complete). What already passed on exactly this code is `reused`, so after a clean verify this takes seconds; anything changed since runs again. Any failure: back to Build. Never ship red. No blueprint: run the stack preset's commands yourself.
   Then set `Status: shipped` in `plan.md` once the PR is open or updated.
2. Walk the test cases table. Every row is `pass`, `fail` or `manual-pending`. Any `fail`: back to Build.
3. Stage only this goal's files by path, plus its `.plans/<slug>/` folder (the PR carries its plan, decisions and evidence). Never stage `.plans/**/.agent-copy.md`, `.env*`, build output or coverage.
4. Commit messages follow the blueprint's `commit` setting, else `type(scope): subject`. Never `--no-verify`; if a hook fails, fix the cause.

## Where it lands

Commit on the current branch; never create or switch branches (the person owns them). Then `gh pr view --json number,url,body` for this branch:

- **No PR yet:** push the branch and open one with the body below.
- **An open PR:** push to it. Don't open another one. Add or replace a `## Follow-up` section at the end of its body (`gh pr edit <n> --body-file <file>`, keeping the rest as it was): what changed, why, tests, and the plan folder section it came from.

## The PR

You write the PR body yourself, from `plan.md`, `decisions.md` and the files in `evidence/`: every claim in it traces to one of them. When the change needs doc edits (README, `docs/`, CHANGELOG), `/cox:mode` gives those to the `cox-writer` agent, and you check each claim it wrote against `evidence/`. In `/cox:lite` and the bug-fix fast lane you write the docs too.

If the repo has a PR template (`.github/PULL_REQUEST_TEMPLATE.md` or the blueprint's `pr.template`), fill it. Otherwise use this, 40 lines at most, empty headings dropped:

```markdown
## Why
<the goal in the brief's words (`brief.md` → What I heard), the need behind it, and the issue it closes>

## What changed
<grouped by area, not by file>

## Scope
<out of scope, and follow-ups filed>

## Tradeoffs
<rulings worth a reviewer's attention, parked findings, blueprint deviations with reasons>

## Blast radius
<what else this touches; sibling flows checked>

## Verification
<commands run with their result lines; test case table summary; proof artifacts>
<manual-pending cases as unchecked boxes>
```

Long logs, run histories and big tables go in a file or a PR comment; link them from the body.

## Several repos

A workspace run ships each touched repo this way, in build order, then links the PRs to each other and states the merge order: `workspace.md`, "Ship: one PR per repo".

## After the PR

Open it ready for review unless the blueprint says drafts. Stop there: merging is the person's call. If the repo has an external validator (CI review bot, greenlight, etc.), pass it an **intent paragraph** built from the goal, out of scope, deviations and rulings. Thin intent causes false findings.
