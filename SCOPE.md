# Scope

What cox-factory and cox-ba are for, and the decisions about what they will not do. Read this before proposing a feature: a proposal that conflicts with a "No" here needs a new reason, not the old one again.

## What belongs

A skill, agent, hook or script belongs here when **both** hold:

1. It answers a failure someone actually hit while building software with Claude Code (a missed requirement, a shipped bug, an unproven "done", a lost decision), not a hypothetical one.
2. It fits the way the factory works: intent confirmed before work, rules from the project's own blueprint, evidence before claims, the person decides at the stops.

## No, and why

| Not doing | Why |
|---|---|
| A server, web UI, desktop app or CLI that runs agents | Anything that runs Claude outside Claude Code on a subscription login is not what those plans are for. Cox was such an app until 0.0.6 and was retired for this reason. |
| Calling Claude from skills, hooks or scripts (Agent SDK, API, background `claude -p`) | Same reason. Scripts here are deterministic (`lint.mjs`, `validate-plugin.mjs`, `scan-private.mjs`). The evals are a maintainer tool, run by hand. |
| Schedules, triggers, daemons, unattended loops by default | The person drives the work. `autonomous` and `babysit` run only when asked, with an exit condition. |
| Multi-user features (shared rooms, routing other people's requests) | One person, one Claude Code session. Teams share through the `.cox/` committed in the repo. |
| Creating, switching or deleting branches | Branches are the person's. Runs commit on the branch they start from; an open PR is updated, not duplicated. |
| Merging PRs or resolving Sentry issues on its own | Merge and resolve are the person's calls. |
| Tokens or secrets in `.cox/` | Links only. Each person signs in with their own tools. |
| BA and developer skills that call each other | Two plugins, two audiences. They meet only on the board, where people move cards. |
| Company- or team-specific workflow in skills | Open source: anyone's stack, anyone's process. Specifics go in a project's blueprint. |
| A skill per framework | The blueprint's stack presets and rules carry the framework; skills stay stack-agnostic. |
