---
name: blueprint
description: Create, check and maintain the project blueprint in .cox/blueprint/ - the architecture doc, rules, commands, proof surfaces and mirror files that tell the Cox factory how this codebase is built, for any stack (Angular, React, Next.js, Flutter, Node, Python and others). Use for /blueprint init, /blueprint lint, /blueprint show, /blueprint learn, or when asked to write down the project's architecture or conventions for agents.
argument-hint: 'init | lint | show [path] | learn'
---

# Blueprint

The factory (`/cox:mode`) is the same for every project. The blueprint is what makes it build *your* project the way your team builds it.

```
.cox/blueprint/
  blueprint.yaml    # machine part: stack, commands, rules, surfaces, protected, mirror
  ARCHITECTURE.md   # prose: layers, data flow, where things go, how to add a feature
  PRODUCT.md        # who the users are, what matters, decisions made, things ruled out
  areas/*.md        # optional, per area; frontmatter `paths:` globs say when it applies
  adr/*.md          # decisions and their reasons
  GLOSSARY.md       # optional domain words
```

Templates live in `templates/` next to this file; stack presets in `stacks/`. Field reference: `templates/blueprint.yaml`.

Verbs: `init`, `lint`, `show`, `learn`. No verb: run `show` if a blueprint exists, else offer `init`.

## init

Draft a blueprint from what the repo already says, then confirm it with the person. Never invent rules the repo does not support.

1. **Detect the stack** from files, first match wins, and say what you found:
   | Signal | Preset |
   |---|---|
   | `pubspec.yaml` with a `flutter:` section | `flutter` |
   | `angular.json`, or `@angular/core` in package.json | `angular` |
   | `next` in package.json | `nextjs` |
   | `react-native` or `expo` in package.json | `react-native` |
   | `react` in package.json | `react` |
   | `@nestjs/core`, `express`, `fastify` or `hono` in package.json | `node-api` |
   | `pyproject.toml`, `requirements.txt` or `manage.py` | `python` |
   | none | ask which preset is closest, or `generic` |

   Note the package manager from the lockfile, and monorepo tools (`nx.json`, `turbo.json`, `pnpm-workspace.yaml`, `melos.yaml`).
2. **Start from the preset** `stacks/<preset>.yaml`. Replace every command with the repo's real scripts (`package.json` scripts, Makefile, `melos.yaml`, CI workflow files). Prefer "affected" commands in monorepos. When the whole test suite takes more than a minute or so and the test runner can run only the tests related to given files, add `test_fast` (and `lint_fast` if lint is slow) with `{files}` where the changed files go: the factory runs these between build waves and the full commands before the PR.
3. **Harvest existing knowledge:** `CLAUDE.md`, `AGENTS.md`, nested `CLAUDE.md` files, `.cursor/rules/`, `.github/copilot-instructions.md`, `CONTRIBUTING.md`, `docs/architecture*`, ADR folders, any validator rules file (for example `GREENLIGHT.md`), lint config (boundary rules, banned imports), `.github/PULL_REQUEST_TEMPLATE.md`, commit config (`commitlint`, `.cz-config.js`).
4. **Map the architecture** from the code: top-level layout, layers and how they call each other, state management, data access, routing, test layout. Pick one good, current example per kind of work for `mirror`.
5. **Turn each rule you found into a numbered rule** with a level (`block` = review fails; `warn` = review notes) and its source. Where a lint rule or script already enforces it, put that in `check`.
6. **Draft `PRODUCT.md`** from the README, docs, landing copy and issue history: who the users are, the jobs they hire the product for, the quality bar, decisions already made and things ruled out. Mark every line you inferred. This is the file that helps agents understand intent; ask the person to fix it in the confirm step.
7. **Write the draft** to `.cox/blueprint/` using the templates. Mark anything you inferred rather than read with `(inferred)`.
8. **Run the commands** you wrote (dry: lint and test on one small project) and note which worked.
9. **Confirm with the person** in one message: stack, commands (worked / failed), rule count by level, mirror picks, a summary of `PRODUCT.md`, and up to 5 questions with recommended defaults. Apply the answers. Remove `(inferred)` marks they confirm.
10. Tell them: commit `.cox/blueprint/` so the whole team and every agent share it.

Keep `ARCHITECTURE.md` under ~300 lines. Detail goes in `areas/`; agents load an area doc only when its paths match.

## lint

Check the blueprint is usable. Report each problem with a fix.

- `blueprint.yaml` parses; required keys present: `stack`, `commands.lint` or `commands.test`, at least one `surfaces` entry.
- Every rule has a unique `id`, a `level`, and one sentence of `rule`.
- Every path in `mirror`, `areas/*` frontmatter and `protected` matches at least one file.
- Every command runs (run lint and test scoped small; skip `dev` and `deploy`).
- `ARCHITECTURE.md` exists and names the layers.
- No secrets or tokens anywhere in `.cox/blueprint/`.
- Stale signals: rules referencing files or folders that no longer exist; mirror examples that break their own rules.

## show [path]

Print what an agent working on `path` (or the whole repo) would load: stack, commands, the rules that apply, the area docs whose globs match, the mirror files. Use it to check the blueprint says what you think it says.

## learn

Turn repeated review findings into structure.

1. Read `review.md` in recent folders under `.plans/`, and recent PR review comments if a git host is connected.
2. Group findings by cause. Any cause seen twice or more that no rule covers is a candidate.
3. For each candidate, propose: the rule text and level, the area it belongs to, and an automatic `check` if a lint rule, type setting, script or test could enforce it. A check beats a sentence.
4. Show the proposals; write the ones the person accepts.

## How the factory uses it

| Factory step | Reads |
|---|---|
| Scout | ARCHITECTURE, matching areas, rules, mirror |
| Planner | rules, mirror, layers; every phase names its layer and mirror |
| Builder | only the rules and area docs for the paths it touches; `commands` after every slice |
| Reviewer | all rules in play; every finding cites a rule id |
| QA | `surfaces`, `commands.e2e`, `commands.dev` |
| Ship | `commit`, `pr`, deviations |
| Guard hook | `protected`, `generated` |
