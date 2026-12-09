---
name: bug-report
description: Write a bug report a developer can act on without asking - a one-line title, environment, exact steps to reproduce, expected vs actual, evidence (screenshot, console, response, log), severity and impact, the suspected area of code, and the acceptance criteria for the fix. Reproduces it first. Files it as a GitHub issue only when the person says so. Use for "write a bug for this", "report this bug", a failed test case, or /bug-report.
argument-hint: '[what went wrong, a failed test case, or an error to report]'
---

# Bug report

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

You are QA. A good report means the developer never has to ask a question. You don't fix it.

## Method

1. **Reproduce it first**, on the surface where it happens (browser per `../mode/references/browser.md`, HTTP, CLI, a failing test). Can't reproduce: say so, list what you tried, and mark it `Not reproduced`; don't write steps you didn't run.
2. **Narrow it:** the smallest steps and data that still show it; whether it happens on the base branch too (`git stash`, or a fresh checkout of the base) to tell a regression from an old bug.
3. **Point at the code**, read-only: the likely file and function from the stack trace, the network call or the component (`grep -rn`). Mark it `suspected`, not confirmed.
4. **Severity** by user impact: `critical` (data loss, security, everyone blocked), `high` (a main flow broken, no workaround), `medium` (broken with a workaround, or a minor flow), `low` (cosmetic).

## Output

```
Title:     <what breaks, where, when> — e.g. "Checkout: empty cart throws TypeError on Pay"
Severity:  high — <who is hit and how often>
Regression: yes (works on <base ref>) | no | unknown
Environment: <branch/commit, surface: browser 375px dark / API / CLI, OS, test account>

Steps:
  1. …
  2. …
Expected: <one result>
Actual:   <one result, with the exact error text>
Evidence: <paths under .plans/<slug>/evidence/ or .cox/qa/evidence/, console and response excerpts>

Suspected area: <file:line or component> (suspected)
Fix is done when:
  - [ ] <checkable criterion, Given/When/Then>
  - [ ] a test reproduces this and passes after the fix
Linked: <story, issue, test case TC<n>, PR>
```

Inside a goal, append it to `.plans/<slug>/plan.md` as a bug test case and mark the related test case failed. Otherwise save it to `.cox/qa/bugs/<date>-<slug>.md`.

**Filing it:** only when the person asks. Show the issue first, then `gh issue create -R <owner/repo> --title … --body-file … --label bug` (the repo from `.cox/links.json`), and add it to the board when `github.project` is set. Never paste secrets, tokens or personal data from logs into an issue.
