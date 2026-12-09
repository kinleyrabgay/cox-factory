---
name: sentry-triage
description: Sentry issues into work. Lists the project's unresolved Sentry issues (org and projects from .cox/links.json) with users affected, events and the code location of each; the person picks one or more and it proceeds - one issue goes to sentry-fix, several get grouped, ranked, mapped to the code and the top ones reproduced, then filed or fixed one by one. Never resolves, ignores or assigns anything in Sentry and never pushes code. Use for "what's in Sentry", "triage Sentry", "what's breaking in production", a Sentry issue link, after a release, or /sentry-triage.
argument-hint: '[project, release:<v>, env:<name>, level:<error|fatal>, new | frequent, all, or an issue id/link]'
---

# Sentry triage

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

Production errors into a short list of real work. You read Sentry and the code; you change neither. How to reach Sentry, which org and projects, and how to treat event data: `../mode/references/sentry.md`. Read it first.

## 1. List

Unresolved issues for the projects in `.cox/links.json` (or the project in the argument), at most 25:

| Argument | Filter |
|---|---|
| a project slug | that project only |
| `release:<version>` | first seen in that release (`release:latest` = the newest) |
| `env:<name>` | that environment (default: production when it exists) |
| `level:fatal`, `level:error` | at least that level |
| `new` | first seen in the last 24 hours |
| `frequent` (default sort) | most events in the last 24 hours |
| `all` | skip picking: triage everything listed (step 3) |
| an issue id, short id (`WEB-4X`) or link | skip the list, go to step 2 with that issue |

One table, ordered by users affected, then events:

```
 #  │ Short id │ Title                                │ Users │ Events 24h │ Last seen │ Release │ Where                       │ Flags
 1  │ WEB-4X   │ TypeError: cart.items is undefined   │   312 │      1,204 │ 3m        │ 2.14.0  │ src/cart/total.ts:42        │ new, spiking
 2  │ API-2K   │ TimeoutError: payments               │    41 │         88 │ 1h        │ 2.14.0  │ api/payments/charge.py:118  │ PR #311
```

- **Where:** the first in-app frame mapped to a file in this repo (`git ls-files`); `?` when it doesn't map.
- **Flags:** new in the latest release; spiking (24h events far above the 14-day daily average); already linked to an open issue or PR (`gh issue list --search "<short id>"`, `gh pr list --search "<short id>"`); likely duplicate (same exception type and in-app top frame as a row above).

Then ask: **"Pick one (`1` or `WEB-4X`), several (`1,3`), or `all` to triage the list."** Wait for the answer.

## 2. One issue picked

Pull the issue and its latest event, show a short summary (what breaks, for how many users, since when, where in the code, Confirmed or Likely cause), then suggest the next step and wait for "yes":

| The issue | Next |
|---|---|
| a clear bug in this repo | `/cox:sentry-fix <short id>`: failing test, fix, fail → pass proof, on the current branch |
| unclear cause | `debug` with the issue |
| not in this repo, expected, or noise | say why in one line; the person decides what to do in Sentry |
| already fixed on this branch, or a PR is open | say so and stop |

## 3. Several picked, or `all`

1. **Group duplicates:** same exception type and same in-app top frame are one problem, even across releases. Keep the one with the most users; note the others.
2. **Map to code:** for each, the first in-app frame → `file:line` at the release's commit (`git show <release-sha>:<file>` when the code has moved). Follow the path `.cox/blueprint/ARCHITECTURE.md` describes, one or two layers up, until the cause is plausible.
3. **Already known?** Open issues, PRs and earlier `.plans/` folders. A known issue gets "seen again" with the new count, not a new ticket.
4. **Rank** by user impact, not event count: users affected × how bad (data loss, payment, login, crash > degraded > cosmetic) × still happening (last seen in the current release). Use `.cox/blueprint/PRODUCT.md` to judge which flows matter most. A spike after a release goes to the top and names the release.
5. **Verify the top 3–5:** reproduce cheaply and safely (a failing test built from the event's shape with made-up data; never against production data, never with real user data). Mark each cause `Confirmed` (repro + evidence) or `Likely` (stack plus code reading). Never present `Likely` as `Confirmed`.

Report:

```
Release:  <current> · <n> picked · <n> new since <release>
1. <short id> <title> — <users> users, <events> events, since <release>   [Confirmed|Likely]
   Where:   <file:line> — <one line on the cause>
   Repro:   <failing test path, or steps>
   Fix:     <the smallest fix path> · ACs: <2-3>
   Next:    fix it: /cox:sentry-fix <short id> | file a ticket | needs a product decision: <question>
Duplicates: <grouped ids → kept one>
Noise:      <expected or not actionable, and why>
```

Ask which to fix or file. Fixes run one at a time through `/cox:sentry-fix`; tickets are filed with `gh issue create` only after the person agrees.

## Rules

- **Read-only** in Sentry: nothing is resolved, ignored, assigned or commented on. That stays with the person.
- No code changes here; fixes happen in `sentry-fix`.
- Never print personal data from events (emails, names, IPs, request bodies); summarise instead.
