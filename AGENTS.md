# Notes for agents working on this repo

This repository is two Claude Code plugins: cox (root) and cox-ba (`ba/`). Read `SCOPE.md` and `CONTRIBUTING.md` first.

- **Run `npm run check` before saying done.** It validates both plugins, typechecks, tests and scans for private strings. Paste its result.
- **Never mix BA and developer skills.** Nothing in `ba/` reads or links to the root plugin's skills or files, and the reverse. `validate-plugin.mjs` rejects links that leave a plugin's folder.
- **Keep it generic.** No company names, internal URLs or one team's workflow in skills, templates, examples or tests. Put private strings in `~/.config/cox-factory/deny` so `npm run scan` catches them.
- **Nothing calls Claude from outside Claude Code**: no Agent SDK, no API calls, no background `claude -p` in skills, hooks or scripts.
- **A new or renamed skill** needs: a folder name equal to `name`, a description under 600 characters, an `argument-hint`, a row in the plugin's README, and an entry in its CHANGELOG. Internal steps get `user-invocable: false`; skills that write, push or post get `disable-model-invocation: true`.
- **Subagent prompts** (agents/*.md and briefs in `skills/mode/references/delegation.md`) start from a fresh context: give them everything they need, never "as discussed".
- **Bump versions** on release only, as `RELEASING.md` describes; `npm run validate` fails if versions and changelogs disagree.
