# Getting started

A first run, start to finish. Commands below are the plugin's (`/cox:mode`). After a [project install](installation.md#b-project-install-short-names) they drop the prefix (`/mode`).

## 1. Set up the repo (once per repo)

```
/setup
```

It checks the tools you need (git, `gh`, Sentry access, the browser), writes `.cox/links.json` (repo, board, Sentry), and runs `/blueprint init`, which detects the stack, reads what your repo already says about itself (`CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, lint config, PR template, CI scripts), and drafts `.cox/blueprint/`. Then it asks you to confirm in one message:

```
Stack:    angular (Nx monorepo, yarn)
Commands: lint ✔  test ✔  build ✔  e2e – (no e2e cases found)
Rules:    9 block · 4 warn   (from CLAUDE.md, eslint boundaries, CONTRIBUTING.md)
Mirror:   feature → libs/features/customer · spec → libs/features/customer/src/lib/customer.bl.spec.ts

Questions:
1. Is libs/features/customer still the best example of a feature? [yes]
2. Should agents ask before touching tsconfig.base.json? [yes]
3. Default PR state: ready or draft? [ready]
```

Answer, then commit it:

```bash
git add .cox/blueprint && git commit -m "chore: add cox blueprint"
```

**More than one repo?** If the product is an API repo and an app repo (or more), open Claude Code in the folder that holds them and run `/setup` there. It sets up a workspace, so one run can change the repos together: [Workspaces](workspaces.md).

Skipping this step works too. `/cox:mode` falls back to a stack preset, but it cannot know your house rules.

## 2. Hand it a task

```
/cox:mode #840
```

`#840` is a GitHub issue. You can also write the task in plain words, paste an error, or name a Sentry issue or a PR.

## 3. What happens

```
cox:mode · feature · 4 tasks · plan .plans/840-bulk-price-import/plan.md
goal: shop admins can import prices from a CSV · smallest change: upload dialog + parser + one mutation
```

1. **Scout.** An agent reads the code and the blueprint and writes a short brief with `file:line` references. You do not see the exploration, only the result.
2. **Plan.** A folder at `.plans/840-bulk-price-import/`. `plan.md` holds the goal, out of scope, acceptance criteria, test seams, phases, a test case for every criterion, and at most 5 open questions, each already planned on a recommended answer. (A rough idea with nothing to anchor it gets a ⛔ readback before this step.)
3. **⛔ Approve.** Read `plan.md`. Answer the questions or reply `go` to keep every recommended answer. Edit the file directly if you like, or tell it what to change.
4. **Build.** One fresh agent per task, test first, following the blueprint's example files. Tasks that share no files build at the same time; lint and tests run after every wave, and a check that already passed on exactly the same code is not run again.
5. **Early review** of the risky tasks: the one that sets the data shape, and anything in money, auth or data-loss code. Up to 3 fix rounds.
6. **Verify**, all at once on the same diff: **proof** where users meet the change (a browser at the blueprint's widths, an emulator, real API calls), the **final review** of the whole branch by an agent that did not write it (spec, rules, and does it solve what you asked?), and a **security** pass when the changed files call for one.
7. **One fix wave** for whatever those found, re-checked.
8. **PR.** Opened ready for review, with verification results and any decisions the run made on its own.

From step 3 to step 8 it does not stop to ask you things it can decide. It writes each decision into `decisions.md` instead:

```
Ruling: rows with a blank SKU are reported, not imported — AC3 is silent — cost if wrong: small follow-up
```

A small, clear task (one area, a handful of files, nothing in money or auth) skips most of this: `/cox:mode` sends it to the short cycle and says so in its first line. Say "full" if you want every step.

If the run is cut off (a rate limit, a closed terminal), open Claude Code in the same folder and say `/cox:mode continue`. It goes on from the wave it stopped in.

It stops only for something irreversible, something security-sensitive, a side effect outside your working copy (push to a shared branch, merge, deploy), or a plan that turns out to be broken.

## Edit the plan any time

`plan.md` is yours as much as the factory's. Change an acceptance criterion, delete a phase, add a test case, or write a note in plain words, before you approve or while it builds. Before every step the factory checks for your edits, applies them, and logs what it did:

```
Plan edit: AC2 now 10,000 rows (was 5,000) — reopened task 1 and TC9; parser streams instead of loading the file
```

Your edits always win over decisions the factory made on its own.

## 4. The result

```
Goal:     shop admins can import prices from a CSV
Playbook: feature · 4 tasks
Plan:     .plans/840-bulk-price-import/ (1 edit by you, applied)
Tests:    14/14 (2 manual pending)
Review:   5 round(s) · 0 parked
Proof:    browser at 375/768/1440 · 4 manual cases pass
Rulings:  3
PR:       https://github.com/acme/shop/pull/930 · waiting for your review and merge
```

You review and merge. The factory never merges for you.

## Where things live

| Path | What | Commit it? |
|---|---|---|
| `.cox/blueprint/` | your architecture, rules, commands | yes |
| `.plans/<issue>-<slug>/` | `plan.md`, `decisions.md`, `review.md`, `evidence/`: the record of each run | yes: the PR carries it |
| `.cox/workspace.json` | in a folder that holds several repos: the list of repos and which calls which ([Workspaces](workspaces.md)) | yes, when that folder is a repo your team shares |
| `.plans/**/.agent-copy.md` | the factory's last copy of `plan.md`, used to spot your edits | no: add it to `.gitignore` |

The factory commits on the branch you run it from and never makes its own; for parallel work, give each task its own worktree. Fixes after the PR is open: `/cox:lite <fix>` on the same branch updates that PR.

Small, clear task? `/cox:lite <task>` runs the short cycle: one plan stop, the Lead builds, one review. See [Two speeds](../README.md#-two-speeds-mode-and-lite).

Next: [Examples](examples.md) for other kinds of work, or [Writing a blueprint](blueprint.md) to sharpen the rules.
