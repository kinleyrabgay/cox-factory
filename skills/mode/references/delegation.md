# Delegation

Read this before starting any agent in a `/cox:mode` run.

- Every agent's brief starts with: `Read <absolute path of the mode skill folder>/worker.md before anything else.`
- Next: `Method: <plugin path>/skills/<skill>/SKILL.md` for the agent's skill: scout → `readback` notes only, planner → `plan`, builder → `build-slice` (bug work also `debug`), reviewer → `review`, QA → `prove`, security → `security-pass`. The writer has no method skill: its brief is the goal, the plan folder, the diff file, the evidence paths, the rulings, the docs to touch (or "none"), the PR template (the repo's, or the one in `pr-body.md`) and the file to write the PR body to.
- Then: the goal, the task, the `.plans/<slug>/` path, the blueprint sections and rule ids that apply, the `mirror` files, and the done condition. Nothing else from your context: fresh agents do not inherit your history, and that is the point.
- **A builder's brief carries what the scout found for its files:** the scout brief's lines for the task's paths (`file:line`, the pattern to mirror, sibling flows, data gaps), copied word for word, plus `Do not scan the repo again; read these, then the files your task names.` A builder that rediscovers the codebase pays for the scout twice.
- **In a workspace run** every brief also carries the "Workspace run" lines from `workspace.md` ("Briefs"): the agent's repo and its absolute path, that repo's blueprint, the plan folder, and the other repos it may read. One repo's rules never go into another repo's brief.
- One fresh builder per task. Never chain one builder across tasks.
- Hand reviewers the diff as a file (`git diff <base>..HEAD > <file>`), with the base you recorded *before* the builder started. Never `HEAD~1`.
- Never pre-judge a reviewer ("don't flag X", "at most minor"). Let it raise the finding, then rule on it in the fix loop.
- **Pick the model, every time.** Pass `model` on every Agent call, resolved in this order: the fix loop's tier-up (round 3, `fix-loop.md`) → the blueprint's `models.<role>` → the default below. Passing it is what makes the blueprint win over the agent file and over a `CLAUDE_CODE_SUBAGENT_MODEL` the person set for other work. `inherit` means the Lead's own model. Say the models in the route line once: `models: planner opus · builder opus · writer haiku`.

  | Role (agent) | Default | Why |
  |---|---|---|
  | scout (`cox-scout`) | opus | reads a lot, must not miss the rule or sibling that matters |
  | planner (`cox-planner`) | opus | the plan is where intent is kept or lost |
  | builder (`cox-builder`) | opus | writes the code; a weak builder costs review rounds |
  | reviewer (`cox-reviewer`) | opus | catches what the builder missed |
  | security (`cox-security`), adversary (`cox-adversary`) | opus | exploits and edge cases need the strongest model |
  | qa (`cox-qa`) | sonnet | drives surfaces and records results |
  | writer (`cox-writer`) | haiku | doc changes, from facts already proven |

  A mechanical single-file builder task (a rename, a copy change, a config line) may drop to `sonnet` by ruling, unless the blueprint sets `models.builder`.
- **The writer starts only when docs change** (README, `docs/`, CHANGELOG). You write the PR body yourself from the plan and the evidence (`pr-body.md`).
- Parallelize only independent work: disjoint files, layers or services. Shared writes run one after another. Start the agents of one wave in a single message so they run at the same time.

## Build waves

The plan's `## Waves` lists which tasks run together. Every builder of a wave works in the same working tree on the same branch, so a wave is safe only under these rules.

**Before a wave**

- Check the wave against the plan's file lists: two tasks that name the same file, or one that needs another's output (a type, a route, a migration), are not one wave. Move the later one to the next wave and log a ruling. In doubt, run them one after another.
- Record the base: `git rev-parse HEAD`.
- A wave of one task runs as it always did: the builder runs the blueprint checks (`checks.mjs --set fast`) and commits its own slices.

**The brief of every builder in a wave of two or more** adds, word for word:

```
Parallel wave: other builders are changing other files in this working tree right now.
- Touch only the files your task names. Files changing outside them are not yours and not a problem.
- Do not run git add, commit, stash, checkout, restore or reset. The Lead commits.
- Do not edit plan.md, decisions.md or .agent-copy.md. Put build log lines, rulings, deviations and Proven-by paths in your report.
- Run your own test files, and lint and types for your files. A failure in a file outside your task is another builder's work in progress: name it under Noticed and leave it.
```

At most 3 builders at once. In a workspace that is 3 across all repos; tasks in different repos never share a file, and the wave order follows `workspace.md`, "Build order and waves".

**After a wave**

1. Read every report and `git status --short`. A file changed that no task of the wave names: find out which builder did it before anything else.
2. Run the blueprint checks once: `node <mode skill folder>/checks.mjs --set fast --out .plans/<slug>/evidence/wave-<n>-checks.txt` (in a workspace: per repo that had a task in the wave, `--repo <path>`, to `evidence/<repo>/wave-<n>-checks.txt`). After a wave of one task this costs nothing: the builder just ran the same commands on the same code, so every line says `reused`. Red: the JSON carries the end of the failing output; give it to one fresh builder with the files it touches, then run the checks again. The next wave starts only on green. The fast set leaves out the build and uses the blueprint's quicker test command when it has one; the full set runs on the frozen diff (`fix-loop.md`, "Verify").
3. Commit task by task, by path: `git add <the task's files>` then `git commit`, one commit per task, in the plan's order. A hook failure is fixed at its cause, never bypassed.
4. Write the builders' lines into `plan.md` (Build log, deviations, Proven-by) and `decisions.md` (rulings), then refresh `.agent-copy.md`.
5. Task reviews the wave owes (`fix-loop.md`) start together, each on its own task's diff: `git diff <wave base>..HEAD -- <the task's files>`.

## Own panes (agent teams)

Plain subagents run inside your session and never get a terminal pane of their own. When the person has turned on Claude Code's agent teams, every worker can run as a teammate in its own pane instead.

- Check once per run: `echo "${CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS:-0}"`. Not `1` → start agents as subagents, as above.
- `1` → give every agent you start a short unique `name` with its role and task: `scout`, `planner`, `builder-t1`, `reviewer-t1-r2`, `reviewer-final`, `qa`, `security`, `adversary-2`. A named agent starts as a teammate, which opens in its own pane when Claude Code runs inside tmux or iTerm2 (`teammateMode: "auto"`).
- The brief is the same, and it must stand alone: a teammate gets only its brief and the project, never your history. Builder ≠ reviewer still holds: a reviewer is always a new teammate, never a builder you message again.
- Read a teammate's result when it reports back, exactly as a subagent's. Its report is still not evidence; the diff and command output are.
- A teammate that finishes does not exit: it goes idle and keeps its pane. As soon as you have read its report, shut it down: `SendMessage` to its name with the message `{"type": "shutdown_request"}`. It approves and its pane closes. If it is still there after its next turn, stop it with `TaskStop` and its name.
- Keep at most 5 teammates alive at once, and shut the finished ones down before starting the next wave.
- **Before the final reply, shut down every teammate you started** (and any left from an earlier step), even after a failure or a stop. A run that ends with idle panes isn't finished.
- Teammates can't start teammates of their own, and permission prompts from them appear in your pane. Under `claude -p` (evals, CI) teams never start, so the run uses subagents.
