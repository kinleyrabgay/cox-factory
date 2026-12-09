# Delegation

Read this before starting any agent in a `/cox-mode` run.

- Every agent's brief starts with: `Read <absolute path of the cox-mode skill folder>/worker.md before anything else.`
- Next: `Method: <plugin path>/skills/<skill>/SKILL.md` for the agent's skill: scout → `readback` notes only, planner → `plan`, builder → `build-slice` (bug work also `debug`), reviewer → `review`, QA → `prove`, security → `security-pass`.
- Then: the goal, the task, the `.plans/<slug>/` path, the blueprint sections and rule ids that apply, the `mirror` files, and the done condition. Nothing else from your context: fresh agents do not inherit your history, and that is the point.
- One fresh builder per task. Never chain one builder across tasks.
- Hand reviewers the diff as a file (`git diff <base>..HEAD > <file>`), with the base you recorded *before* the builder started. Never `HEAD~1`.
- Never pre-judge a reviewer ("don't flag X", "at most minor"). Let it raise the finding, then rule on it in the fix loop.
- Model tiers: mechanical single-file tasks → fast model; multi-file integration and debugging → standard model; scout, architecture, review, security → the most capable model.
- Parallelize only independent work: disjoint files, layers or services. Shared writes run one after another.
