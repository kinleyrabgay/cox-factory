---
name: sentry-triage
description: Triage Sentry issues into work - pull unresolved issues (by project, release or a link), group duplicates, map each stack trace to the project's code, rank by user impact, reproduce the top ones, and file or hand off each with evidence and a fix path. Never resolves or ignores issues in Sentry and never pushes code. Use for "triage Sentry", a Sentry issue link, "what's breaking in production", or after a release.
---

# Sentry triage

Turn production errors into a short, ranked list of real work. You read Sentry and the code; you change neither.

## 1. Pull

- **Where from:** a Sentry issue link, a project, or "since release X". Use the Sentry MCP tools when connected; otherwise `sentry-cli` or the Sentry API with the token the person gives you. In Cox: `cox sentry issues` and `cox sentry handoff <id>`.
- **What:** unresolved issues, newest first, with: title, culprit, first and last seen, event count, users affected, release, environment, and the latest event's stack trace, breadcrumbs and tags.
- Respect a limit (default 20 issues per run) so a noisy project doesn't flood the run.

## 2. Group and map

- **Duplicates:** same exception type and same in-app top frame are one problem, even across releases. Keep the one with the most users; note the others.
- **Map to code:** for each issue, the first in-app frame → `file:line` in this repo at the release's commit (`git show <release-sha>:<file>` when the code has moved). Follow the path the blueprint's ARCHITECTURE.md describes, one or two layers up, until the cause is plausible.
- **Already known?** Search open tickets and earlier `.plans/` folders (`gh issue list --search "<exception>"`). A known issue gets "seen again" with the new count, not a new ticket.

## 3. Rank

Order by user impact, not event count: users affected × how bad (data loss, payment, login, crash > degraded > cosmetic) × still happening (last seen in the current release). Use `PRODUCT.md` to judge which flows matter most to the people who use the product. A spike after a release goes to the top and names the release.

## 4. Verify the top ones

For the top 3–5: reproduce cheaply and safely (a failing test from the event's inputs is best; never against production data). Mark each cause `Confirmed` (repro + evidence) or `Likely` (stack plus code reading). Never present `Likely` as `Confirmed`.

## 5. Report and hand off

```
Release:  <current> · <n> unresolved · <n> new since last run
1. <title> — <users> users, <events> events, since <release>   [Confirmed|Likely]
   Where:   <file:line> — <one line on the cause>
   Repro:   <failing test path, or steps>
   Fix:     <the smallest fix path> · ACs: <2-3>
   Next:    <ticket link | "start a fix goal: cox goal ..." | needs a product decision: <question>>
Duplicates: <grouped issue ids → kept one>
Noise:     <issues that are expected or not actionable, and why>
```

Ask before filing tickets or starting fix goals. Leave resolving, ignoring and assigning issues in Sentry to the person. The fix itself is the `debug` skill (or a Cox goal).
