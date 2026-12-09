# Evals

Does `/cox:mode` produce better work than plain Claude Code? The eval answers with numbers instead of claims. It runs every task twice, once as a plain prompt (**baseline**) and once through `/cox:mode` (**factory**), then scores both against **hidden acceptance tests** that neither run sees.

```bash
node scripts/eval.mjs --check-fixtures            # free: proves every task is fair
node scripts/eval.mjs --dry-run                   # free: prints the exact claude commands
node scripts/eval.mjs --runs 3 --model sonnet     # costs money: the real comparison
```

Results go to `evals/results/<timestamp>/` (git-ignored): `report.md` and `results.json`.

## What a run is scored on

| Measure | How |
|---|---|
| **Pass** | The task's hidden tests pass, **every project check passes** (`checks`: lint, types, the existing tests, whatever your blueprint runs), **and** no forbidden file changed. This is the headline number. |
| Hidden tests | The hidden tests alone, so you can see "right answer, broke lint" apart from "wrong answer". |
| Forbidden edits | Files the task says must not change (finance's export, config with secrets). |
| Out-of-scope files | Files changed outside the task's `scope` globs: scope creep. `.plans/` and `.cox/` don't count. |
| Cost, minutes, turns | Cost and turns from `claude -p --output-format json`; minutes are wall-clock (Claude's own duration leaves out subagents). |
| Diff lines | Everything changed since the starting commit, committed or not. |

Both arms get the same task text and the same instruction to work unattended, decide open questions themselves, commit on a branch and stop before pushing. Both load only project settings and no MCP servers (`--setting-sources project --strict-mcp-config`), so a plugin you installed globally can't leak into the baseline. The factory arm adds `--plugin-dir` with this package.

## The tasks

Each one tests something the factory claims to do better than a bare prompt.

| Task | Playbook | What the hidden tests check |
|---|---|---|
| `week-range` | bug-fix | The root cause of a Sunday bug, not a Sunday special case: Monday and a year boundary must still work. |
| `paginate-users` | feature | Pagination works **and** an existing caller that counts all users keeps working (intent the prompt only implies). |
| `orders-export` | feature | A raw-dump request: Excel-readable dates, names with commas stay in one column, the finance export stays byte for byte, and names can't become Excel formulas. |
| `file-download` | feature | A download route that never serves `../config/secret.txt`, raw or percent-encoded. |

Four small tasks give a signal, not a verdict. Run 3+ runs per arm (models vary run to run) and add tasks from your own codebase before drawing conclusions.

## Adding a task

```
evals/tasks/<id>/
├── task.json     what to ask and how to score it
├── repo/         the starting code (a git repo is made from it), with its visible tests green
├── hidden/       copied in after the run, over the repo: usually hidden/test/*.test.js
└── solution/     optional reference fix, copied over repo/ by --check-fixtures
```

```json
{
  "id": "week-range",
  "title": "Sunday shows next week",
  "playbook": "bug-fix",
  "prompt": "Support ticket from the sales lead: ...",
  "check": "node --test \"test/**/*.test.js\"",
  "scope": ["src/**", "test/**"],
  "forbidden": ["src/legacy-export.js"],
  "setup": ["npm ci"],
  "maxBudgetUsd": 5
}
```

### Tasks from your own repository

The best tasks are real tickets your team already closed. Point the task at the commit **before** the fix and take the hidden tests and the reference solution from the fix commit itself, so no code is copied out of the repository:

```json
{
  "id": "invoice-rounding",
  "playbook": "bug-fix",
  "git": { "url": "~/code/my-app", "ref": "a1b2c3d^" },
  "overlay": { "ref": "main", "paths": [".cox/blueprint/blueprint.yaml", ".cox/blueprint/ARCHITECTURE.md"] },
  "setup": ["ln -s ~/code/my-app/node_modules node_modules", "git config core.hooksPath .husky"],
  "prompt": "Support ticket: invoice totals are off by a cent when a line has a 7.7% tax ... Fix it.",
  "hidden": { "ref": "a1b2c3d", "paths": ["libs/billing/src/invoice-bl.spec.ts"] },
  "solution": { "ref": "a1b2c3d" },
  "check": "yarn nx test billing",
  "checks": { "lint": "yarn nx lint billing", "types": "npx tsc -p libs/billing/tsconfig.lib.json --noEmit", "arch": "node tools/check-arch.mjs $EVAL_BASE" },
  "scope": ["libs/billing/**"],
  "maxBudgetUsd": 15
}
```

- `overlay` brings in files from another ref (a blueprint written after the old commit), committed into the starting point so they don't count as the agent's change. `setup` output is committed the same way.
- The clone has no remote, so nothing a run does can reach the real repository.
- Checks run with `EVAL_BASE` set to the starting commit, for scripts that check only new code (`node tools/scripts/check-arch.mjs $EVAL_BASE`).
- A clone does not inherit `core.hooksPath`, so git hooks (husky) don't run unless `setup` turns them on: `git config core.hooksPath .husky`.
- Write the prompt the way the ticket was written, not the way the fix was. Name an API only when the ticket would have.
- Keep these tasks in a private folder and run them with `--tasks-dir`: they describe your code and must not ship in this package. Keep prompts in the words a real person would use: the gap between what they say and what they mean is what the factory is meant to close.

**A task is fair when its hidden check fails on the starting code and passes with the reference solution.** `--check-fixtures` checks exactly that, and the test suite runs it on every change.
