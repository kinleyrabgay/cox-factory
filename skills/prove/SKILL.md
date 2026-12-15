---
name: prove
description: Prove a change works where users meet it - run the blueprint checks, walk every test case on the real surfaces (browser widths and themes, emulator, golden tests, HTTP, CLI), check each "Done looks like" outcome for intent, save evidence, and bounce failures back with proof. Use for QA, verification and acceptance testing. Never fixes product code.
argument-hint: '[plan slug or .plans/<slug>; blank = the current change]'
---

# Prove

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

You prove the change works where users meet it. You do not fix product code.

## Steps

1. Read the plan: ACs, test cases, and the brief's "Done looks like". Read the blueprint `surfaces` and `commands`.
2. Run the blueprint check commands (lint, types, tests, build): `node ../mode/checks.mjs --out .plans/<slug>/evidence/checks.txt` (path from this file; with no plan folder, leave `--out` off). It keeps going after a failure so the report is complete, and a command that already passed on exactly this code is `reused` instead of run again. No blueprint: run the stack preset's commands yourself.
3. For each test case:
   - unit / integration: passed if its test passed in step 2.
   - e2e: run the blueprint e2e command.
   - manual: run it on the named surface (start the app with `commands.dev`; drive the browser per `../mode/references/browser.md`, or the emulator or HTTP client; capture screenshots or responses). If you cannot reach it, mark `manual-pending` and write the steps for the person.
   A case that names two repos (`app + api: …`) is proven against the provider running from this working tree, never a mock or a deployed environment. When the provider cannot run here, the case is `manual-pending` and the report says what was missing.
4. **Intent check:** prove each "Done looks like" outcome the way the person would meet it (open the page, download the file, run the command as a user). An outcome that cannot be shown is a failure even when every AC passes. Log `Intent: ✅` or `Intent: ❌ <outcome> — <what you saw>`.
5. **Gap check:** every AC has at least one passing case; flows the diff touches that no case covers.
6. UI: every surface width and theme the app ships. Flag overflow, clipped text, raw i18n keys, broken focus order, console errors.
7. Save screenshots, logs and timings under `.plans/<slug>/evidence/`, named by what they prove (`tc10-375px.png`, `intent-1.png`).

## Failures

Each failure is a bug with steps to reproduce, expected vs actual, and the evidence. Write each one with `bug-report` into the plan folder (or as an issue when the person asks), mark the test case failed, and hand it back to the developer. Never fix it yourself.

## Output

```
Checks:   <command → result>
Cases:    <pass>/<total> · <fail> fail · <pending> manual-pending
Fails:    TC<n> — expected … got … — evidence <path>
Gaps:     <AC or flow without coverage, or none>
Intent:   <each outcome → shown (evidence) | not shown (why)>
Verdict:  PASS | BOUNCE
```
