# Delegation

Read this before starting any agent in a `/cox:mode` run.

- Every agent's brief starts with: `Read <absolute path of the mode skill folder>/worker.md before anything else.`
- Next: `Method: <plugin path>/skills/<skill>/SKILL.md` for the agent's skill: scout → `readback` notes only, planner → `plan`, builder → `build-slice` (bug work also `debug`), reviewer → `review`, QA → `prove`, security → `security-pass`. The writer has no method skill: its brief is the goal, the plan folder, the diff file, the evidence paths, the rulings, the docs to touch (or "none"), the PR template (the repo's, or the one in `pr-body.md`) and the file to write the PR body to.
- Then: the goal, the task, the `.plans/<slug>/` path, the blueprint sections and rule ids that apply, the `mirror` files, and the done condition. Nothing else from your context: fresh agents do not inherit your history, and that is the point.
- One fresh builder per task. Never chain one builder across tasks.
- Hand reviewers the diff as a file (`git diff <base>..HEAD > <file>`), with the base you recorded *before* the builder started. Never `HEAD~1`.
- Never pre-judge a reviewer ("don't flag X", "at most minor"). Let it raise the finding, then rule on it in the fix loop.
- **Pick the model, every time.** Pass `model` on every Agent call, resolved in this order: the fix loop's tier-up (rounds 4–5, `fix-loop.md`) → the blueprint's `models.<role>` → the default below. Passing it is what makes the blueprint win over the agent file and over a `CLAUDE_CODE_SUBAGENT_MODEL` the person set for other work. `inherit` means the Lead's own model. Say the models in the route line once: `models: planner opus · builder opus · writer haiku`.

  | Role (agent) | Default | Why |
  |---|---|---|
  | scout (`cox-scout`) | opus | reads a lot, must not miss the rule or sibling that matters |
  | planner (`cox-planner`) | opus | the plan is where intent is kept or lost |
  | builder (`cox-builder`) | opus | writes the code; a weak builder costs review rounds |
  | reviewer (`cox-reviewer`) | opus | catches what the builder missed |
  | security (`cox-security`), adversary (`cox-adversary`) | opus | exploits and edge cases need the strongest model |
  | qa (`cox-qa`) | sonnet | drives surfaces and records results |
  | writer (`cox-writer`) | haiku | PR body and docs, from facts already proven |

  A mechanical single-file builder task (a rename, a copy change, a config line) may drop to `sonnet` by ruling, unless the blueprint sets `models.builder`.
- Parallelize only independent work: disjoint files, layers or services. Shared writes run one after another.

## Own panes (agent teams)

Plain subagents run inside your session and never get a terminal pane of their own. When the person has turned on Claude Code's agent teams, every worker can run as a teammate in its own pane instead.

- Check once per run: `echo "${CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS:-0}"`. Not `1` → start agents as subagents, as above.
- `1` → give every agent you start a short unique `name` with its role and task: `scout`, `planner`, `builder-t1`, `reviewer-t1-r2`, `qa`, `security`, `adversary-2`. A named agent starts as a teammate, which opens in its own pane when Claude Code runs inside tmux or iTerm2 (`teammateMode: "auto"`).
- The brief is the same, and it must stand alone: a teammate gets only its brief and the project, never your history. Builder ≠ reviewer still holds: a reviewer is always a new teammate, never a builder you message again.
- Read a teammate's result when it reports back, exactly as a subagent's. Its report is still not evidence; the diff and command output are.
- A teammate that finishes does not exit: it goes idle and keeps its pane. As soon as you have read its report, shut it down: `SendMessage` to its name with the message `{"type": "shutdown_request"}`. It approves and its pane closes. If it is still there after its next turn, stop it with `TaskStop` and its name.
- Keep at most 5 teammates alive at once, and shut the finished ones down before starting the next wave.
- **Before the final reply, shut down every teammate you started** (and any left from an earlier step), even after a failure or a stop. A run that ends with idle panes isn't finished.
- Teammates can't start teammates of their own, and permission prompts from them appear in your pane. Under `claude -p` (evals, CI) teams never start, so the run uses subagents.
