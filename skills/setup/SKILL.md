---
name: setup
description: Set up this repo for cox-factory - check the tools each person needs (git, gh, Sentry access, the browser), create .cox/blueprint/ (stack, commands, rules, surfaces, PRODUCT.md, ARCHITECTURE.md) drafted from what the repo already says, and .cox/links.json (repo, board, Sentry), then confirm everything with the person before writing. Safe to run again - it never overwrites what the team wrote. Use for /cox:setup, "set up cox", "set up the factory here", or the first time in a repo.
argument-hint: '[--check to only report what is missing]'
disable-model-invocation: true
---

# Set up cox-factory in this repo

Creates the two things every cox-factory skill reads, committed with the repo so the whole team shares them:

```
.cox/
  links.json        # repo, board, Sentry, trackers: links only, never tokens
  blueprint/        # how this project is built: blueprint.yaml, ARCHITECTURE.md, PRODUCT.md, areas/, adr/
```

`--check`: do steps 1 and 2 only, report what is missing, write nothing.

## 1. Tools (report, never install or sign in for the person)

Run each and show one line per tool, ✅ or what to do:

| Check | Command | If missing |
|---|---|---|
| git repo | `git rev-parse --show-toplevel` | run setup inside the repo |
| GitHub CLI | `gh auth status` | `gh auth login`; boards also need `gh auth refresh -s project` |
| Sentry (optional) | Sentry MCP tools connected, or `sentry-cli info`, or `SENTRY_AUTH_TOKEN` set (check only that it is set; never print it) | see `../mode/references/sentry.md` |
| Figma (optional, for `/cox:ui-audit`) | Figma MCP tools connected (`get_screenshot`, `get_metadata`), or `FIGMA_TOKEN` set (check only that it is set) | `claude mcp add --transport http figma https://mcp.figma.com/mcp`, then sign in |
| Browser for QA | the plugin's Playwright MCP tools respond (`browser_snapshot` on `about:blank`), or `npx -y playwright@1 --version` | first run: `npx -y playwright@1 install chromium` |
| Node | `node --version` (18+) | only needed for the plugin's scripts and the browser |

Missing tools never stop setup; they only limit which skills work.

## 2. What exists

`ls .cox/blueprint .cox/links.json 2>/dev/null`. A file that exists belongs to the team: never overwrite it. Missing pieces get created; for existing files, suggest additions as a diff and wait for a yes.

## 3. The blueprint

Follow the `blueprint` skill's **init** (`../blueprint/SKILL.md`): detect the stack, start from the preset, replace commands with the repo's real scripts, harvest rules from `CLAUDE.md`, `AGENTS.md`, lint config and CONTRIBUTING, draft `ARCHITECTURE.md` and `PRODUCT.md`, mark everything inferred with `(inferred)`. A `blueprint.yaml` that still says `Started from the "<x>" preset` is a skeleton: fill it in rather than starting over, keeping any line the team changed.

## 4. Links

Draft `.cox/links.json` (format: `../mode/references/links.md`):

- `github.repo` from `git remote get-url origin`.
- Ask for the Projects board URL (optional) and the Sentry org and projects (optional). Linear and Jira only if the team uses them.
- Links only. Never write a token, key or password into `.cox/`.

An existing `links.json`: merge only the keys that are missing.

## 5. Confirm, then write

Show the person: the files you will create, the inferred lines in `PRODUCT.md` and `ARCHITECTURE.md`, and the `links.json` content. They fix or approve; then write.

## 6. Finish

- Run the commands you wrote into the blueprint, scoped small (lint and test on one small package; skip `dev` and `deploy`), and note which worked.
- `node "${CLAUDE_PLUGIN_ROOT}/scripts/lint.mjs"` checks the blueprint without Claude. Run it now and fix any ✖. For CI, the same script works from a clone of this plugin: `node <clone>/scripts/lint.mjs`.
- Tell them: commit `.cox/` so the team and every agent share it.
- Next steps, one line each: `/cox:tasks` to pick work, `/cox:mode <task>` to build, `/cox:sentry-triage` for production errors.

Business analysts use the separate `cox-ba` plugin and its own `/cox-ba:setup`; this skill never creates BA files.
