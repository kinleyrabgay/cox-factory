# Testing

Two kinds of checks, kept apart on purpose.

## Static: every PR, no model calls

`npm run check`, also run by CI (`.github/workflows/check.yml`, Ubuntu and macOS):

| Check | What it proves |
|---|---|
| `npm run validate` (`scripts/validate-plugin.mjs`) | Both plugins load: manifests parse, versions agree with the marketplace and changelogs, every skill and agent has valid frontmatter (strict: duplicate keys, unquoted `: `, unknown keys), names match folders, descriptions stay under 600 characters, every `../<skill>/SKILL.md`, `references/` and `playbooks/` link resolves inside the plugin, hook and MCP files exist, and each README mentions every skill a person can type. |
| `npm run typecheck`, `npm test` | The code: the guard hook's decisions and its fail-open behaviour, the session-start hook, `risk.mjs`, `workspace.mjs`, `checks.mjs`, `resume.mjs`, `lint.mjs`, `scan-private.mjs`, the eval harness, and the validator itself (including the breakage it must catch). |
| `npm run scan` | No home path or denied string in any tracked file. |
| `npm run evals:fixtures` | Every eval task is fair: its hidden check fails at the start and passes with the reference solution. |

## Behavioural: by hand, before a release

Skills are instructions to a model; their behaviour is measured with real Claude Code runs, never in CI (that would run Claude unattended on someone's plan).

- `node scripts/eval.mjs` runs each task in `evals/tasks/` through plain Claude Code and through `/cox:mode`, and scores both against hidden acceptance tests. Use `--runs 3` for a release and put the result table in the release notes.
- New skills get a manual walkthrough on a real repo before release: what you ran, what it did, what you expected. Record it in the PR.
