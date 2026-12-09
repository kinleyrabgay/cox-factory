---
name: cox-lite
description: The short-cycle Cox factory for small, clear work - a modal and its wiring, a form field, a small endpoint, a contained feature or fix. Same blueprint, laws and evidence as /cox-mode, but the Lead plans and builds itself, there is one stop (a short plan) and one review at the end; security and adversary passes still run whenever risk.mjs asks. Use for /cox-lite, "cox lite", "lite mode", "short cycle", or when the person wants the factory's rules without the full pipeline. Flags - --go (no plan stop), --rounds N (review rounds, default 1).
argument-hint: '[--go] [--rounds N] [task, issue number/URL]'
---

# Cox lite

The short cycle of the Cox factory. **Same rules, fewer hand-offs.** You are the Lead and you build it yourself: no scout, planner, builder or QA agents. What stays is what catches real problems: the blueprint, tests, the blueprint checks, one independent review, and every pass `risk.mjs` asks for.

For anything bigger, foggy or risky, use `/cox-mode`. The files named below live in the `cox-mode` skill folder next to this one (`../cox-mode/`).

## Flags

Read them from the start of the request, then drop them from the task text.

| Flag | Effect | Default |
|---|---|---|
| `--go` | No plan stop: open questions get your recommended default, recorded as rulings | stop once at the plan |
| `--rounds N` | Review rounds (1–3). Round 2+ reviews only the fix diff | 1 |

## 0. Load the blueprint

Do step 0 of `../cox-mode/SKILL.md` (blueprint, area docs for the paths you will touch, `CLAUDE.md`), and follow its laws (section 1): goal first, evidence before claims, smallest change, follow the blueprint, tests red before green, builder ≠ reviewer, rulings not stalls, every loop has a cap.

## 1. Is it lite-sized?

Lite fits when **all** of these hold. Check them from the request and a quick read of the code (you read it yourself; no scout):

- One area of the codebase (one feature lib, one module, one service).
- About 12 files or fewer, tests and translations included.
- No new data model, database migration or API contract other teams consume.
- Not in money, auth, permissions or data-deletion code (the blueprint's `high_risk_paths`).
- The goal is clear: the request says what done looks like, or one question settles it.

If one fails, say which in one line and ask: `This is bigger than lite (<reason>). Switch to /cox-mode? [recommended: yes]`. With `--go`, switch without asking and say so. A defect with an unknown cause also goes to `/cox-mode` (bug-fix playbook): lite does not guess at causes.

## 2. ⛔ Plan (one stop)

Write `.plan/<issue>-<slug>/plan.md` yourself, short (`.plan/<slug>/` with no issue). It is the only file in the folder besides `evidence/`:

```
# <title>
Goal: <one sentence> · Smallest change: <one sentence>
Mode: cox-lite · rounds <N>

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

Show it in one message (goal, ACs, files, questions) and wait for "yes" or edits. The person's edits to `plan.md` win, now and later (law 8). With `--go`, don't wait: write each question's default under `## Rulings` as `Ruling: <what> — <why> — <cost if wrong>` and keep going.

Announce the route first:

```
cox-lite · <n> files · rounds <N> · plan .plan/<slug>/plan.md
goal: <one sentence>
```

## 3. Build (you)

1. Record the base: `git rev-parse HEAD` → write it in `plan.md` as `Base: <sha>`.
2. For each AC: the failing test at the agreed seam first (save its output to `evidence/red.txt`), then the minimal code, following the blueprint's mirror files and rules (cite rule ids when a rule shapes a decision). Don't commit a red test on its own: pre-commit hooks reject it.
3. Run **all** blueprint `commands` for the touched project in one shell call: `{ cmd1; cmd2; …; } > .plan/<slug>/evidence/checks.txt 2>&1`. Fix what fails in your files. A failure in a file you didn't touch is existing debt: note it in one line and move on.

## 4. Risk (computed, not judged)

Run `node <cox-mode folder>/risk.mjs <base>` and save its output to `evidence/risk.json`. Trust its output; don't read its source.

- `security: true` → start one fresh `cox-security` agent on the diff. Findings → fix them yourself, run the checks again.
- `adversary: true` → start 2 fresh `cox-adversary` agents (money, auth, data loss). Only run-proven findings count.
- `lite: false` → the change outgrew lite. Say so in the reply (`grew to <files> files / <lines> lines`), and run the review with `--rounds` at least 2.

Lite may **add** a pass; it never skips one `risk.mjs` asked for.

## 5. Proof (UI changes only)

If the change shows on screen and the blueprint has a UI `surface`: one capture round at its widths, in each theme the app ships, on the real app (or the stack's golden tests on mobile). Compare with the ACs and the design if there is one; fix what is plainly wrong (overflow, clipping, misalignment, missing state) once, capture again, save to `evidence/`. No multi-round polish loop: that is `/cox-mode ui`.

## 6. Review (one reviewer)

`git diff <base> > .plan/<slug>/evidence/diff.patch`, then start **one** fresh `cox-reviewer`. Its brief, and nothing else from your context: `Read <cox-mode folder>/worker.md first. Method: <plugin>/skills/review/SKILL.md.` + the goal, the ACs and test cases, the rule ids in play, the mirror files, the diff file, and "final review: spec, quality and intent verdicts".

- Fix its findings yourself and run the checks again.
- Rounds left and a Blocker or Major was found → next round gets the previous report and **only the fix diff** (`git diff <round-start>`), per `../cox-mode/references/fix-loop.md`. Minor-only findings get no next round.
- Rounds used up with something still open → park it under `## Rulings` with its reason, and list it in the reply.
- Intent ❌ → one question to the person: change the plan or the build?

## 7. Ship

One shell call: `git add` the change, its tests and `.plan/<slug>/`, and commit on a branch (never the base). Open the PR with the body from `../cox-mode/references/pr-body.md`; mark it `cox-lite`. Stop before merge. The stops after the plan are the same four as `/cox-mode` (section 4): destructive, security-sensitive, outside side effects, a broken plan.

## Reply

```
Goal:     <one sentence>
Mode:     cox-lite · <files> files · <lines> lines · rounds <used>/<N>
Tests:    <pass>/<total>
Checks:   <commands> → <result>
Risk:     security <yes/no> · adversary <yes/no> (<passes run>)
Review:   spec ✅|❌ · quality ✅|❌ · intent ✅|❌ · <parked> parked
Proof:    <what ran on which surface, or "no UI">
PR:       <url> · waiting for your review and merge
```

Then rulings worth reading and open decisions, if any.
