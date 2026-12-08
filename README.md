# cox-factory

**A software factory for coding agents.** Type `/cox-mode <task>` and the task goes through one disciplined pipeline: route → scout → clarify → plan → build in tested slices → independent review → proof on the real surface → security → PR. You are asked at most twice before code is written. After that the run makes recorded decisions instead of stalling, until a PR is waiting for your review.

It is framework-agnostic. The **blueprint** (`.cox/blueprint/`) tells the factory how *your* project is built: architecture, layers, rules, commands, how to prove work, which files to copy from. Angular, React, Next.js, React Native, Flutter, Node, Python or anything else.

Works on its own in Claude Code, and is the built-in factory of [Cox](https://github.com/kinleyrabgay/coxswain).

## Install in Claude Code

Needs [Claude Code](https://code.claude.com), Git and Node.js 18+.

**As a plugin** (commands are `/cox-factory:cox-mode` and `/cox-factory:blueprint`). Inside Claude Code:

```
/plugin marketplace add kinleyrabgay/cox-factory
/plugin install cox-factory@cox-factory
```

**Into a project** (short commands `/cox-mode` and `/blueprint`). In your terminal:

```bash
git clone https://github.com/kinleyrabgay/cox-factory ~/.cox-factory
cd path/to/your-project
node ~/.cox-factory/scripts/install.mjs
```

Restart Claude Code after either one. Team setup, updating, removing and checking the install: **[docs/installation.md](docs/installation.md)**.

## Quick start

```
/blueprint init                      # once per repo: drafts .cox/blueprint/ from what the repo already says
/cox-mode #812                       # a GitHub issue
/cox-mode fix sentry SHOP-4411       # an error report
/cox-mode invoice list takes 4s, get it under 1s
/cox-mode how does token refresh work?
```

Commit `.cox/blueprint/` so your team and every agent share it. A full first run, with what you will see at each step: **[docs/getting-started.md](docs/getting-started.md)**.

## Documentation

| Guide | |
|---|---|
| [Installation](docs/installation.md) | Plugin, project install, team setup, update, remove |
| [Getting started](docs/getting-started.md) | Your first run, start to finish |
| [Examples](docs/examples.md) | What to type for bugs, features, refactors, perf, PRs, triage, questions |
| [Writing a blueprint](docs/blueprint.md) | Make the factory follow your architecture, for any stack |
| [Troubleshooting](docs/troubleshooting.md) | When something does not work |

## Playbooks

`/cox-mode` reads the request and picks one:

| Playbook | For | Proves it with |
|---|---|---|
| bug-fix | defects, crashes, regressions | a repro that fails before and passes after, on the same surface |
| feature | new behavior, 1–5 tasks | a test case for every AC, written before code |
| wayfinder | foggy ideas, 6+ tasks | a decisions doc, a spec, tickets in dependency waves |
| ui | screens from a design | screenshots at every width or device and theme |
| refactor | same behavior, new shape | characterization tests that stay green |
| perf | measured slowness | before/after numbers, same method |
| quick | one obvious file | the blueprint checks |
| triage | batches of reports | verified, deduped, classified tickets |
| babysit | PRs to merge-ready | CI green, threads resolved |
| autonomous | long unattended runs | a written exit condition |
| investigate | read-only questions | `file:line` traces and probe runs |

## The rules every run follows

1. Goal first. 2. Evidence before claims. 3. Name the data shape before logic. 4. Smallest change the evidence justifies. 5. Follow the blueprint; deviations are written down. 6. Tests at agreed seams, red before green, one slice at a time. 7. The builder never reviews its own work. 8. Rulings, not stalls. 9. Every loop has a cap. 10. Lessons become structure.

After plan approval the run stops for only four things: irreversible actions, security-sensitive actions, side effects outside the working tree (push to shared branches, merge, deploy, messaging people), or a plan so broken every path is a guess.

## The blueprint

```
.cox/blueprint/
  blueprint.yaml    # stack, commands, rules (with ids), surfaces, protected, generated, mirror
  ARCHITECTURE.md   # layers, data flow, how to add a feature
  areas/*.md        # loaded only when a task touches their paths
  adr/*.md          # decisions and why
```

Rules have ids (`ARCH-1`), so every review finding cites the rule it breaks. A rule with a `check` command is enforced by a tool, not by a prompt. `/blueprint learn` turns findings that keep coming back into new rules.

Stack presets in `skills/blueprint/stacks/` give sensible defaults when a repo has no blueprint yet.

## Agents

| Agent | Job |
|---|---|
| cox-scout | read-only brief with `file:line` and the rules in play |
| cox-planner | plan file: ACs, seams, phases, test cases |
| cox-builder | one task, test first, following the mirror files |
| cox-reviewer | spec and quality verdicts; remembers earlier rounds |
| cox-qa | proof on the blueprint surfaces |
| cox-security | exploitable issues in the diff only |
| cox-adversary | tries to break high-risk changes; keeps only findings a run proves |

## Guard hook

`hooks/guard.mjs` runs before every tool call. It blocks `--no-verify`, force-push, pushing to the base branch, recursive deletes outside the project, reading secret files, writing key literals and editing `generated` paths, and asks before editing `protected` paths or discarding local changes. No dependencies.

## Credits

Built on ideas from four MIT-licensed projects. See [CREDITS.md](CREDITS.md).

## License

MIT
