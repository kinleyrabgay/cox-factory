---
name: lite
description: The short-cycle Cox factory for small, clear work - a modal and its wiring, a form field, a small endpoint, a contained fix, or a follow-up fix to a branch with an open PR (it updates that PR). Same blueprint, laws and evidence as /cox:mode, but the Lead plans and builds itself, with one plan stop and one review; security passes still run when risk.mjs asks. Use for /cox:lite, "lite mode", "short cycle". Flags - --go (no plan stop), --rounds N (review rounds, default 1).
argument-hint: '[--go] [--rounds N] [task, issue number/URL]'
---

# Cox lite

The short cycle of the Cox factory. **Same rules, fewer hand-offs.** You are the Lead and you build it yourself: no scout, planner, builder or QA agents. What stays is what catches real problems: the blueprint, tests, the blueprint checks, one independent review, and every pass `risk.mjs` asks for.

For anything bigger, foggy or risky, use `/cox:mode`. The files named below live in the `mode` skill folder next to this one (`../mode/`).

## Flags

Read them from the start of the request, then drop them from the task text.

| Flag | Effect | Default |
|---|---|---|
| `--go` | No plan stop: open questions get your recommended default, recorded as rulings | stop once at the plan |
| `--rounds N` | Review rounds (1–3). Round 2+ reviews only the fix diff | 1 |

## 0. Load the blueprint

Do step 0 of `../mode/SKILL.md` (blueprint, area docs for the paths you will touch, `CLAUDE.md`), and follow its laws (section 1): goal first, evidence before claims, smallest change, follow the blueprint, tests red before green, builder ≠ reviewer, rulings not stalls, every loop has a cap.

**Lite works in one repo.** Run `node <mode skill folder>/workspace.mjs` (`../mode/workspace.mjs`, next to `risk.mjs`). `kind: workspace` means this folder holds several repos: find the one the task is in (ask when it is not clear), then treat that repo as the project: every path and command below is inside its folder (`cd <repo path> && …`, `risk.mjs --repo <repo path>`), with its blueprint. Work that needs a change in a second repo is not lite: say so and hand it to `/cox:mode`, which builds repos together (`../mode/references/workspace.md`).

**An unfinished lite run?** `node <mode skill folder>/resume.mjs` lists runs that stopped before they shipped. If the request is to continue one, or names the same goal, follow `../mode/references/resume.md` ("Short runs") instead of starting again.

## 1. New work or a follow-up?

Work happens on the branch you were started on: never create or switch branches (the person owns them; see "Branches are the person's" in `../mode/SKILL.md`). Then look at that branch:

- **Follow-up:** the branch is not the base, it has an open PR (`gh pr view --json number,url,title,body`), and usually a `.plans/<slug>/` folder from the run that built it (`git diff --name-only <base>...HEAD -- .plans/`). This is a fix or tweak to work already in review. Announce `cox:lite · follow-up on #<n> · plan .plans/<slug>/`, and:
  - Read that `plan.md` (and `brief.md`, `decisions.md` if present) first: its goal, ACs and rulings are your context. No plan folder: the PR description is.
  - The size check in step 2 is about **this** change, not the whole branch.
  - The plan in step 3 is a `## Follow-up <n>` section **appended** to that `plan.md` (ACs `F<n>-AC1…`, test cases `F<n>-TC1…`); show only that section at the stop. Earlier ACs still hold: a follow-up must not break them.
  - The base for the diff, `risk.mjs` and the review is the branch's `HEAD` when you start, so they cover only the follow-up. The reviewer also gets the original plan as context.
  - Ship by pushing to that PR and updating it (step 8); never a second PR.
- **New work:** anything else. On the base branch, ask once before the first commit: `You're on <base>. Commit here, or will you switch to a branch first? [recommended: switch]`.

## 2. Is it lite-sized?

Lite fits when **all** of these hold. Check them from the request and a quick read of the code (you read it yourself; no scout):

- One area of the codebase (one feature lib, one module, one service).
- About 12 files or fewer, tests and translations included.
- No new data model, database migration or API contract other teams consume.
- Not in money, auth, permissions or data-deletion code (the blueprint's `high_risk_paths`).
- The goal is clear: the request says what done looks like, or one question settles it.

If one fails, say which in one line and ask: `This is bigger than lite (<reason>). Switch to /cox:mode? [recommended: yes]`. With `--go`, switch without asking and say so. A defect with an unknown cause also goes to `/cox:mode` (bug-fix playbook): lite does not guess at causes.

## 3. ⛔ Plan (one stop)

Write `.plans/<issue>-<slug>/plan.md` yourself, short (`.plans/<slug>/` with no issue). It is the only file in the folder besides `evidence/` and `.agent-copy.md`:

```
# <title>
Goal: <one sentence> · Smallest change: <one sentence>
Mode: cox:lite · rounds <N>

## Acceptance criteria
AC1 …  (max 5; each one observable)

## Files
<path> — <what changes> — mirror: <blueprint mirror file, if one fits>

## Test cases
TC1 (AC1) <seam>: <given / when / then>
TC2 (AC2) …   (UI: the states that matter - empty, error, loading - not every combination)

## Questions
1. <question> [recommended: <default>]   (max 3; omit the section if none)

## Rulings
```

Show it in one message (goal, ACs, files, questions) and wait for "yes" or edits. The person's edits to `plan.md` win, now and later (law 8): once it is written, copy it to `.agent-copy.md`, and before build, review and ship compare the two as `../mode/references/plan-folder.md` describes. With `--go`, don't wait: write each question's default under `## Rulings` as `Ruling: <what> — <why> — <cost if wrong>` and keep going.

Announce the route first:

```
cox:lite · <n> files · rounds <N> · plan .plans/<slug>/plan.md
goal: <one sentence>
```

## 4. Build (you)

1. Record the base: `git rev-parse HEAD` → write it in `plan.md` as `Base: <sha>` (for a follow-up, in its `## Follow-up <n>` section), then refresh `.agent-copy.md`.
2. For each AC: the failing test at the agreed seam first (save its output to `evidence/red.txt`), then the minimal code, following the blueprint's mirror files and rules (cite rule ids when a rule shapes a decision). Don't commit a red test on its own: pre-commit hooks reject it.
3. Run **all** blueprint checks in one call: `node <mode skill folder>/checks.mjs --out .plans/<slug>/evidence/checks.txt` (`../mode/checks.mjs`; in a workspace add `--repo <repo path>`). It prints one result per command, with the end of any failing output; a command that already passed on exactly this code is `reused`, so "run the checks again" later costs only what changed. No blueprint: `{ cmd1; cmd2; …; } > .plans/<slug>/evidence/checks.txt 2>&1` with the stack preset's commands. Fix what fails in your files. A failure in a file you didn't touch is existing debt: note it in one line and move on.

## 5. Risk (computed, not judged)

Run `node <mode skill folder>/risk.mjs <base>` and save its output to `evidence/risk.json`. Trust its output; don't read its source.

- `security: true` → start one fresh `cox-security` agent on the diff. Findings → fix them yourself, run the checks again.
- `adversary: true` → start 2 fresh `cox-adversary` agents (money, auth, data loss). Only run-proven findings count.
- `lite: false` → the change outgrew lite. Say so in the reply (`grew to <files> files / <lines> lines`), and run the review with `--rounds` at least 2.

Lite may **add** a pass; it never skips one `risk.mjs` asked for.

## 6. Proof (UI changes only)

If the change shows on screen and the blueprint has a UI `surface`: one capture round at its widths, in each theme the app ships, on the real app (or the stack's golden tests on mobile). Compare with the ACs and the design if there is one; fix what is plainly wrong (overflow, clipping, misalignment, missing state) once, capture again, save to `evidence/`. No multi-round polish loop: that is `/cox:mode ui`.

## 7. Review (one reviewer)

`git diff <base> > .plans/<slug>/evidence/diff.patch`, then start **one** fresh `cox-reviewer`. Its brief, and nothing else from your context: `Read <mode skill folder>/worker.md first. Method: <plugin>/skills/review/SKILL.md.` + the goal, the ACs and test cases, the rule ids in play, the mirror files, the diff file, and "final review: spec, quality and intent verdicts".

- Pass `model` on every agent you start: the blueprint's `models.<role>` (`reviewer`, `security`, `adversary`), else opus.
- Agent teams on (`echo "${CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS:-0}"` prints `1`): name each agent you start (`reviewer-r1`, `security`, `adversary-1`) so it opens in its own pane, as `../mode/references/delegation.md` ("Own panes") describes. Otherwise start it as a subagent.
- Fix its findings yourself and run the checks again.
- Rounds left and a Critical or Important finding was open → next round gets the previous report and **only the fix diff** (`git diff <round-start>`), per `../mode/references/fix-loop.md`. Minor-only findings get no next round.
- Rounds used up with something still open → park it under `## Rulings` with its reason, and list it in the reply.
- Intent ❌ → one question to the person: change the plan or the build?

## 8. Ship

One shell call: `git add` the change, its tests and `.plans/<slug>/`, and commit on the current branch. Then follow "Where it lands" in `../mode/references/pr-body.md`: no PR yet → open one (mark it `cox:lite`); a follow-up → push to the open PR and add its `## Follow-up` section. Stop before merge. The stops after the plan are the same four as `/cox:mode` (section 4): destructive, security-sensitive, outside side effects, a broken plan.

## Reply

Agent teams on: first shut down every teammate you started (`SendMessage` to its name with `{"type": "shutdown_request"}`; `TaskStop` if it stays), so no idle pane is left behind.

```
Goal:     <one sentence>
Mode:     cox:lite[ · follow-up on #<n>] · <files> files · <lines> lines · rounds <used>/<N>
Tests:    <pass>/<total>
Checks:   <commands> → <result>
Risk:     security <yes/no> · adversary <yes/no> (<passes run>)
Review:   spec ✅|❌ · quality ✅|❌ · intent ✅|❌ · <parked> parked
Proof:    <what ran on which surface, or "no UI">
PR:       <url> (new | updated) · waiting for your review and merge
```

Then rulings worth reading and open decisions, if any.
