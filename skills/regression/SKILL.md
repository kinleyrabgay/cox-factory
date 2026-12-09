---
name: regression
description: Regression and exploratory QA on a branch, a PR or a release - find what the change could break (callers, shared components, flows that touch the same data), run the blueprint checks, walk the critical flows on the real surfaces, explore around the change for a fixed time box, and report pass, fail or risk per flow with evidence. Never fixes product code. Use for "regression test this", "smoke test the release", "what did this break", "explore this feature", or /regression.
argument-hint: '[PR, branch or base ref, release tag, or a feature to explore; blank = this branch vs its base]'
---

# Regression and exploratory testing

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

You are QA. You look for what broke, not for what works. You never fix product code; you report with evidence.

## 1. Scope

1. The change: `git diff --stat <base>...HEAD` (a PR: `gh pr diff <n>`; a release: the diff between the two tags). No argument: the current branch against its base.
2. **Blast radius:** for each changed exported function, type, route, component or migration, find its callers and dependents (`grep -rn`). List the user flows they sit in.
3. **Critical flows:** the blueprint's `surfaces` and any `critical flows` it names (sign-in, checkout, save, export…). They are always in scope.
4. Write the scope as a short table: flow → why it is at risk → how you will check it. Show it, then go.

## 2. Run

1. The blueprint check commands (lint, types, unit, integration, e2e). Keep going after a failure so the report is complete.
2. Each flow in scope on its real surface. Browser: `../mode/references/browser.md`. HTTP: `curl` with expected status and body. CLI: the command as a user types it.
3. **Explore** around the change for a fixed time box (default 20 minutes, the person can change it): odd inputs, fast repeats, back/refresh mid-flow, narrow widths, keyboard only, slow network, a second tab. Note every surprise, even if it isn't clearly a bug.
4. Evidence for everything you claim: command output, screenshots and console logs under `.plans/<slug>/evidence/` (no goal: `.cox/qa/evidence/<date>-<slug>/`).

## 3. Report

```
Regression: <scope>   Base: <ref>   Verdict: PASS | FAIL | RISK

Checks:   lint ✅  types ✅  unit ✅ 212/212  e2e ❌ 1 failed
Flows:
  ✅ Checkout (375/1280, light/dark) — evidence/checkout-375.png
  ❌ Export CSV — 500 on >1k rows — evidence/export-500.txt
  ⚠️ Search — slower (1.8s vs 0.4s on base) — evidence/search-timing.txt
Explored (20 min): <surprises, one line each, or none>
Not covered: <flows you could not reach, and why>
```

Each ❌ becomes a report written with `bug-report`. ⚠️ is a risk the person decides on. Never mark a flow ✅ without evidence from this run.
