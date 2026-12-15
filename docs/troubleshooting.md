# Troubleshooting

### `/cox:mode` does not show up

- **Plugin install:** the command is `/cox:mode`. Run `/plugin` and check `cox` is installed and enabled. Restart Claude Code after installing or updating.
- **Project install:** check `.claude/skills/mode/SKILL.md` exists in the folder you opened Claude Code in. Run the installer again if not.
- `/help` lists every command Claude Code has loaded.

### I want the short `/cox:mode` name with the plugin

Plugins always prefix their commands. Use the [project install](installation.md#b-project-install-short-names) for short names. Do not use both at once, or you will have two copies of each command.

### The guard blocked something I meant to do

The message says why, after `cox-factory guard:`. Options:

- **Editing a generated file:** change the source and run `commands.generate` instead.
- **A protected file:** you get a prompt; approve it if the task needs it.
- **Pushing to the base branch:** push a feature branch and open a PR. The base comes from `git.base` in the blueprint (default `main`).
- **A path it wrongly treats as protected or generated:** fix the globs in `.cox/blueprint/blueprint.yaml`.
- **Turn the guard off:** with the plugin, the guard can only be turned off together with the rest of the plugin (`/plugin` → cox-factory → disable). If you want the skills without the guard, use the project install with `--no-hooks`, or remove the `cox-guard.mjs` entry from `.claude/settings.json`.

### The guard does nothing

It needs Node.js 18 or newer on your `PATH`. Test it directly:

```bash
echo '{"tool_name":"Bash","tool_input":{"command":"git push origin main"}}' | node .claude/hooks/cox-guard.mjs; echo "exit=$?"
```

It should print a `cox-factory guard:` message and `exit=2`.

### Workers don't get their own tmux pane

By default the factory's agents (scout, builders, reviewers, QA) are **subagents**: they run inside your Claude Code session and show as background agents in the list under the prompt, never as panes. Only Claude Code **agent teams** open a pane per worker. To turn them on, add this to `~/.claude/settings.json` and restart Claude Code inside tmux (or iTerm2):

```json
{
  "env": { "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" },
  "teammateMode": "auto"
}
```

With that set, `/cox:mode` and `/cox:lite` give each agent a name (`builder-t1`, `reviewer-t1-r2`, `qa`), so each one starts as a teammate in its own split pane. `"auto"` uses panes inside tmux or iTerm2 and runs teammates in-process elsewhere; `"tmux"` forces tmux.

Worth knowing:

- Agent teams are an experimental Claude Code feature. Each teammate is a separate Claude instance, so a run costs more tokens; the factory keeps at most 5 alive at once.
- Teammates get only their brief, never the Lead's conversation, which is how the factory briefs agents anyway.
- Permission prompts from teammates show in the Lead's pane. `/resume` does not bring back in-process teammates.
- A run that already started keeps using subagents. Teams never start under `claude -p`, so evals and CI are unaffected.
- A finished teammate goes idle and keeps its pane until it is shut down. The Lead shuts each one down after reading its report and shuts all of them down before its final reply. If idle panes are still there, tell the Lead "shut down all teammates". Panes left after the Lead exits: close them, or kill the `claude-swarm` tmux session.

Details: [Claude Code agent teams](https://code.claude.com/docs/en/agent-teams).

### It asks too many questions

After plan approval it should only stop for the four reasons in the README. If it stops for things it could decide, check your blueprint does not contain rules like "always ask before…" for reversible choices, and say "use rulings, don't ask" in your prompt.

### The run stopped halfway (rate limit, crash, closed terminal)

Open Claude Code in the same folder, on the same branch, and say `/cox:mode continue`. The run reads its plan folder and git, tells you where it stopped (`resume · at build, wave 2`), and goes on from there: finished tasks are not built again, review rounds already used still count, and files a builder left half-changed are handed to a fresh builder to read and finish. The session start note lists unfinished runs. To see what it would pick up: `node <plugin>/skills/mode/resume.mjs`.

To drop an unfinished run instead, delete its `.plans/<slug>/` folder (and revert its commits if you don't want them).

### A check says `reused` and I don't trust it

`checks.mjs` skips a command only when every file that git does not ignore is byte-for-byte what it was when the command passed, and the result is under four hours old. It cannot see a changed database, env file or `node_modules`. After one of those changed, tell the Lead "run the checks fresh" (`checks.mjs --fresh`).

### It ignores our conventions

The conventions are probably not in the blueprint, or are only in prose. Add them as rules with ids in `blueprint.yaml`, add a `check` where a tool can enforce them, and point `mirror` at good examples. `/blueprint show <path>` prints exactly what an agent working on that path loads.

### Commands fail during build or proof

Run `/blueprint lint`. It runs each command and reports which fail. Commands must work from the repo root, without interaction.

### Runs are slow or expensive

- Small, clear work (a modal and its wiring, a form field) takes the short cycle by itself: `/cox:mode` routes it to lite and says so. One plan stop, the Lead builds, one review. Security passes still run when `risk.mjs` asks. Say "full" when you want the whole pipeline anyway.
- If your test suite is slow, give the blueprint a `test_fast` command that runs only the tests related to the changed files (`pnpm vitest related --run {files}`, `jest --findRelatedTests {files}`, `nx affected -t test`). The factory uses it between build waves; the full `test` still runs before the PR.
- Checks are not repeated on the same code. A `reused` line in `evidence/*checks.txt` means that command already passed on exactly these files earlier in the run.
- Use `quick` work for quick things: say "small change" or keep the prompt to one file.
- Keep `ARCHITECTURE.md` short and move detail into `areas/`, so agents load only what they need.
- Large features cost more because every task gets a fresh builder, and the whole branch gets an independent review. That separation is what keeps quality up; split the feature instead of skipping review.
- Tasks build at the same time only when they share no files. A plan whose tasks all touch the same files runs one after another: ask the planner to split shared state out into its own first task.
- `.plans/<slug>/evidence/timing.txt` has the start and end of every stage, so you can see which one was slow.

### My task needs two repos and the run only sees one

A run changes the repo it was started in. To change several together, put the repos in one folder, open Claude Code in that folder and run `/cox:setup` there; then start `/cox:mode` from that folder. See [Workspaces](workspaces.md). Started inside one repo of a workspace, a run still changes only that repo and writes a handoff file for the others.

### A workspace run stopped with "problems"

`node <plugin>/skills/mode/workspace.mjs <workspace folder>` prints them: a listed repo whose folder is gone or is not a git repo, a `consumes` that names nothing, two repos that consume each other. Fix `.cox/workspace.json`, or run `/cox:setup` in the workspace folder and accept its fixes.

### A cross-repo case is "manual-pending" / "Not proven end to end"

The provider (usually the API) could not be started from your working tree, so the factory did not pretend. Check that its blueprint has a working `commands.dev`, and that what it needs (database, env file) is there; then run `/cox:prove` on the plan folder from the workspace folder, or test those cases by hand before merging.

### Where is the record of a run?

`.plans/<issue>-<slug>/`: `plan.md` (goal, ACs, phases, test cases), `decisions.md` (every ruling and plan edit), `review.md` (review rounds) and `evidence/`.

### Reporting a problem

Open an issue at [github.com/kinleyrabgay/cox-factory/issues](https://github.com/kinleyrabgay/cox-factory/issues) with your Claude Code version, how you installed, the command you ran, and the relevant part of the plan folder.
