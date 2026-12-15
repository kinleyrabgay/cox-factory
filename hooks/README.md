# Hooks

| Hook | When | What it does | If it breaks |
|---|---|---|---|
| `guard.mjs` | Before Bash, Read, Grep, Glob, Edit, Write, MultiEdit, NotebookEdit | Blocks a short list of dangerous actions with a reason (exit 2): pushing to the base branch, force-pushing, `rm -r` outside the project, reading secret files (`.env`, keys), writing to the blueprint's `protected` or `generated` paths, creating or switching branches. In a workspace (a folder holding several repos) the branch, base and blueprint come from the repo a command runs in or a file belongs to. Everything else passes. | **Fails open**: input it cannot read (empty, not JSON, missing fields) is allowed, so a malformed payload never blocks your session. |
| `session-start.mjs` | Session start, `/clear`, after compaction | Adds a few lines of context: start with `/cox:mode`, whether this repo has a blueprint (else suggest `/cox:setup`), whether the folder is or belongs to a workspace of several repos, where links and plans live, and any run that stopped before it shipped (so "continue" picks it up). | Fails open: prints nothing. |

Both are plain Node with no dependencies and run with a timeout (10 s and 5 s). Tests: `test/guard-and-skills.test.ts`, `test/guard-cli.test.ts`, `test/session-start.test.ts`.

**Turn the guard off** for one project: disable the plugin there (`/plugin`), or install the skills without hooks (`node scripts/install.mjs --no-hooks`). There is no per-rule switch; if a rule is wrong for you, open an issue with the command it blocked.
