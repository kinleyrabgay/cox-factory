---
name: setup
description: Set up cox-factory here - in a repo, check the tools (git, gh, Sentry, the browser) and create .cox/blueprint/ and .cox/links.json from what the repo already says; in a folder that holds several repos, create .cox/workspace.json so one run can change them together, and offer setup for each repo. Confirms before writing and never overwrites what the team wrote; safe to run again. Use for /cox:setup, "set up cox", "set up a workspace", or the first time in a repo.
argument-hint: '[repo | workspace] [--check to only report what is missing]'
disable-model-invocation: true
---

# Set up cox-factory in this repo

Creates the two things every cox-factory skill reads, committed with the repo so the whole team shares them:

```
.cox/
  links.json        # repo, board, Sentry, trackers: links only, never tokens
  blueprint/        # how this project is built: blueprint.yaml, ARCHITECTURE.md, PRODUCT.md, areas/, adr/
```

`--check`: do steps 0, 1 and 2 only, report what is missing, write nothing.

## 0. A repo or a workspace?

One command sets up both; where you are decides which. Run `node "${CLAUDE_PLUGIN_ROOT}/skills/mode/workspace.mjs" --discover` (a project install: the `workspace.mjs` in the `mode` skill folder next to this one) and read `isRepo`, `workspace` and `repos`:

| Here | Do |
|---|---|
| a git repo, no repos inside it | **repo setup**: steps 1–6 below |
| not a git repo, and git repos inside it | **workspace setup**: the "Workspace" section, which runs steps 1–6 for each repo that needs them |
| `.cox/workspace.json` already here | **workspace update**: the "Workspace" section, showing only what changed |
| a git repo with other git repos inside it | ask once: `This repo, or a workspace of the <n> repos inside it? [recommended: <the one that fits>]` |

The argument `repo` or `workspace` overrides the table. A monorepo (one git repo, many apps) is a repo: one blueprint covers it, with `paths` on its rules.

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

## Workspace

A workspace is a folder holding the repos of one product, with `.cox/workspace.json` listing them, so one `/cox:mode` run can change several together (format and rules: `../mode/references/workspace.md`). The file holds names and paths only.

1. **Tools:** step 1 once, for the whole workspace.
2. **Find the repos:** the `repos` list from step 0. For each: its path, `origin` remote, current branch and whether it has a blueprint. Show them as a table and ask which belong to the workspace; a repo the person leaves out is left alone.
3. **Draft each entry:**
   - `name`: short and plain (`api`, `app`, `admin`), from what the repo is, not its full folder name. Ask when two would get the same name.
   - `consumes`: read the code, never guess from names. Signs that repo A consumes repo B: an API base URL or GraphQL endpoint in A's env files or config that B serves, a codegen config in A pointing at B's schema, a package B publishes in A's dependencies, A's README naming B. Mark each one you inferred with what you saw.
   - `provides`: one line on what crosses and the file that defines it (`GraphQL schema, src/schema.gql`), when the repo has consumers.
   - `mode: read-only` for a repo the person says the factory must not change (another team's service, infrastructure).
4. **Confirm, then write** `.cox/workspace.json`: show the JSON and the build order (`workspace.mjs` prints `order`), with every inferred `consumes` marked. The person fixes or approves. An existing file: add or change only what differs, as a diff, after a yes.
5. **Each repo:** list the repos with no blueprint and ask which to set up now. For each yes, run steps 2–6 above with that repo as the project: every path is inside that repo's folder, every command starts with `cd <repo path> &&`, and each repo is confirmed in its own message. `read-only` repos need no blueprint.
6. **Finish:**
   - `node "${CLAUDE_PLUGIN_ROOT}/scripts/lint.mjs" <workspace folder>` checks the workspace file and every repo's blueprint. Fix any ✖.
   - Tell them: commit each repo's `.cox/` in that repo. The workspace file lives in the workspace folder: committed when that folder is a git repo the team shares, otherwise local to this machine (a teammate runs `/cox:setup` in their own folder to get one).
   - Next: `/cox:mode <task>` from the workspace folder for work across repos; from inside a repo for work in that repo only.

**Update** (the file exists): compare it with what is on disk and show only the differences: a repo found that is not listed, a listed repo whose folder is gone, a `build` repo with no blueprint, a `consumes` that names nothing. Offer each fix; change nothing without a yes.

Business analysts use the separate `cox-ba` plugin and its own `/cox-ba:setup`; this skill never creates BA files.
