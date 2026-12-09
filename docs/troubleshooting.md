# Troubleshooting

### `/cox-mode` does not show up

- **Plugin install:** the command is `/cox-factory:cox-mode`. Run `/plugin` and check `cox-factory` is installed and enabled. Restart Claude Code after installing or updating.
- **Project install:** check `.claude/skills/cox-mode/SKILL.md` exists in the folder you opened Claude Code in. Run the installer again if not.
- `/help` lists every command Claude Code has loaded.

### I want the short `/cox-mode` name with the plugin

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

### It asks too many questions

After plan approval it should only stop for the four reasons in the README. If it stops for things it could decide, check your blueprint does not contain rules like "always ask before…" for reversible choices, and say "use rulings, don't ask" in your prompt.

### It ignores our conventions

The conventions are probably not in the blueprint, or are only in prose. Add them as rules with ids in `blueprint.yaml`, add a `check` where a tool can enforce them, and point `mirror` at good examples. `/blueprint show <path>` prints exactly what an agent working on that path loads.

### Commands fail during build or proof

Run `/blueprint lint`. It runs each command and reports which fail. Commands must work from the repo root, without interaction.

### Runs are slow or expensive

- Use `/cox-lite` for small, clear work (a modal and its wiring, a form field): one plan stop, the Lead builds, one review. Security passes still run when `risk.mjs` asks.
- Use `quick` work for quick things: say "small change" or keep the prompt to one file.
- Keep `ARCHITECTURE.md` short and move detail into `areas/`, so agents load only what they need.
- Large features cost more because every task gets a fresh builder and reviewer. That separation is what keeps quality up; split the feature instead of skipping review.

### Where is the record of a run?

`.plans/<issue>-<slug>/`: `plan.md` (goal, ACs, phases, test cases), `decisions.md` (every ruling and plan edit), `review.md` (review rounds) and `evidence/`.

### Reporting a problem

Open an issue at [github.com/kinleyrabgay/cox-factory/issues](https://github.com/kinleyrabgay/cox-factory/issues) with your Claude Code version, how you installed, the command you ran, and the relevant part of the plan folder.
