# Getting started

A first run, start to finish. Commands use the short names from a [project install](installation.md#b-project-install-short-names); with the plugin, put `cox-factory:` in front (`/cox-factory:cox-mode`).

## 1. Create the blueprint (once per repo)

```
/blueprint init
```

It detects the stack, reads what your repo already says about itself (`CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, lint config, PR template, CI scripts), and drafts `.cox/blueprint/`. Then it asks you to confirm in one message:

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

Skipping this step works too. `/cox-mode` falls back to a stack preset, but it cannot know your house rules.

## 2. Hand it a task

```
/cox-mode #840
```

`#840` is a GitHub issue. You can also write the task in plain words, paste an error, or name a Sentry issue or a PR.

## 3. What happens

```
cox-mode · feature · 4 tasks · plan .cox/runs/plans/840-bulk-price-import.md
goal: shop admins can import prices from a CSV · smallest change: upload dialog + parser + one mutation
```

1. **Scout.** An agent reads the code and the blueprint and writes a short brief with `file:line` references. You do not see the exploration, only the result.
2. **⛔ Clarify.** At most 5 questions, each with a recommended answer. Reply `defaults` to accept them all.
3. **Plan.** One file: goal, out of scope, acceptance criteria, test seams, phases, and a test case for every criterion.
4. **⛔ Approve.** Read the plan file. Reply `go`, or say what to change.
5. **Build.** One fresh agent per task, test first, following the blueprint's example files. Lint and tests run after every slice.
6. **Review.** A different agent reviews each task: does it meet the spec, and does it follow the rules? Up to 3 fix rounds.
7. **Proof.** The change is checked where users meet it: in a browser at the blueprint's widths, on an emulator, or with real API calls.
8. **Security.** Only exploitable issues in the diff.
9. **PR.** Opened ready for review, with verification results and any decisions the run made on its own.

From step 4 to step 9 it does not stop to ask you things it can decide. It writes each decision into the plan's ledger instead:

```
Ruling: rows with a blank SKU are reported, not imported — AC3 is silent — cost if wrong: small follow-up
```

It stops only for something irreversible, something security-sensitive, a side effect outside your working copy (push to a shared branch, merge, deploy), or a plan that turns out to be broken.

## 4. The result

```
Goal:     shop admins can import prices from a CSV
Playbook: feature · 4 tasks
Plan:     .cox/runs/plans/840-bulk-price-import.md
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
| `.cox/runs/plans/` | plan files: the record of each run | usually no (add `.cox/runs/` to `.gitignore`) |

Next: [Examples](examples.md) for other kinds of work, or [Writing a blueprint](blueprint.md) to sharpen the rules.
