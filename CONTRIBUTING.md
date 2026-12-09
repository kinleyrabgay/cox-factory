# Contributing to cox-factory

Thanks for helping. New playbooks, stack presets, sharper agent prompts, docs and bug fixes are all welcome.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Before you start

- **Bugs:** search [existing issues](https://github.com/kinleyrabgay/cox-factory/issues) first, then open one with the bug template.
- **New playbooks or big changes:** open an issue first to discuss the idea, so the work is not wasted.
- **Security issues:** do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Setup

You need Claude Code, Git and Node.js 22+.

```bash
git clone https://github.com/<you>/cox-factory.git
cd cox-factory
npm install
npm run check                            # typecheck + tests (hooks, scripts, risk, evals) + private-string scan
npm run validate                         # claude plugin validate for cox-factory and cox-ba
```

Rules for every change: BA (`ba/`) and developer skills never mix; everything stays generic (no company names or one team's workflow); nothing calls Claude from outside Claude Code (no Agent SDK, no API calls, no background `claude -p`); `.cox/` holds links only, never tokens.

Try your changes in a real project with a local install:

```bash
node scripts/install.mjs path/to/a/test-project
```

Or load the folder as a plugin marketplace:

```
/plugin marketplace add /absolute/path/to/cox-factory
/plugin install cox-factory@cox-factory
```

Restart Claude Code after each change to a skill or agent.

## What goes where

| Change | Files |
|---|---|
| A rule every run follows | `skills/cox-mode/SKILL.md` (Laws) and `skills/cox-mode/worker.md` if subagents need it too |
| How the short cycle works | `skills/cox-lite/SKILL.md`; size limits in `LITE` in `skills/cox-mode/risk.mjs` |
| A new kind of work | a new file in `skills/cox-mode/playbooks/`, plus a row in the router table in `SKILL.md`, the README and `docs/examples.md` |
| How an agent behaves | `agents/cox-*.md` |
| A new stack | `skills/blueprint/stacks/<stack>.yaml`, plus a detection row in `skills/blueprint/SKILL.md` |
| What the guard blocks | `hooks/guard.mjs` (keep it dependency-free) |

## Writing skills and prompts

- **Short and concrete.** Every line should change what the agent does. Cut anything it would do anyway.
- **Say what to do, not only what to avoid.**
- **Give the reason** when a rule is not obvious; agents apply rules better when they know why.
- **Stack-neutral.** The factory never names a framework. Framework knowledge goes in stack presets; project knowledge goes in the user's blueprint.
- **Check the result on a real task** before and after your change. Include what you ran and what changed in the PR.

## Guard hook changes

`hooks/guard.mjs` exports `decide()`, so behavior can be tested without Claude Code:

```bash
echo '{"tool_name":"Bash","tool_input":{"command":"git push origin main"}}' | node hooks/guard.mjs; echo "exit=$?"
```

Exit 2 blocks, a JSON `permissionDecision: "ask"` asks, silence allows. Add a case for every new rule, including one that must still be allowed.

## Pull requests

- One change per PR, with a title like `feat(playbooks): add migration playbook` ([Conventional Commits](https://www.conventionalcommits.org)).
- Describe why, what changed, and how you checked it.
- `claude plugin validate .` passes.
- Docs updated when behavior changes. Add a line to [CHANGELOG.md](CHANGELOG.md) under Unreleased.

## Developer Certificate of Origin

By contributing you certify that you wrote the contribution or have the right to submit it under the project's MIT license ([DCO](https://developercertificate.org)). Sign off each commit with `git commit -s`.
