# Changelog

All notable changes are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com), and the project uses [Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.4.0] - 2026-12-09

Business-analysis skills (shipped with Cox 0.0.4's BA mode), a cheaper bug-fix fast lane, and PR reviews that judge by the base branch's rules.

### Changed

- **Plan folders are now `.plans/<slug>/`** (was `.plan/`), in every skill, agent and doc. `risk.mjs` and the evals leave both `.plans/` and an old `.plan/` out of the code count.

- **Cheaper bug-fix fast lane**, from profiling a real run (43 Lead tool calls, a third of them overhead): the failing test's red output is saved to `evidence/red.txt` instead of being committed alone (pre-commit hooks reject red commits, and working around them cost 4 calls); all checks run in one call; lint debt in files the fix doesn't touch is noted, not investigated; test, fix and plan folder ship in one commit.
- **Re-reviews cover only the fix.** A fix-loop round's reviewer gets the previous report and that round's diff, not the whole branch again; Minor-only findings get no second round in the fast lane.
- A bug-fix test gets its own red commit only when the repo's hooks accept one (worker, build-slice, debug, bug-fix playbook).

### Added

- `story-review` (a ready / not-ready verdict per story against the project's STORY rules, INVEST and the request; never rewrites) and `ba-ops` (work across the GitHub board, wiki, Asana and team capacity: summaries, release notes, wiki updates, Asana sync, grooming, sprint planning).
- Business analyst skills: `discover` (requirements pack), `user-stories` (INVEST, splitting), `process-map` (as-is/to-be mermaid swimlanes), `gap-analysis` (MoSCoW gaps) and `acceptance` (UAT with a pass/fail verdict), and the `cox-analyst` agent. Cox runs them as the Discover and Accept steps of a goal.
- Evals split each run's cost by agent ("Where the money went" in the report, `agents` in `results.json`), read from `claude -p --output-format stream-json`. Runs that wait on background agents are summed correctly.
- Evals save each run's raw event stream (`streams/<task>-<arm>-<run>.ndjson` in the results folder) for turn-by-turn profiling.
- `scripts/publish.mjs` (maintainers): syncs the package from Cox to the standalone repo in one step: committed files only, history kept, removed files removed, a scan that refuses to publish home paths or any string in `~/.config/cox-factory/deny`, then commit, tag `v<plugin version>` and push with `--push`. Dry run by default.

### Fixed

- `pr-review` reads the blueprint from the PR's base branch (`git show FETCH_HEAD:…`), not the current branch or the PR head, and restores that copy in the checkout. A PR that edits `.cox/blueprint` is reviewed as a proposed rule change.
- `pr-review` runs every rule's `check` command (once each) and quotes the result; a failing check is a blocker, and fork PRs list them as unverified.

## [0.3.0] - 2026-12-08

### Added

- Evals: `node scripts/eval.mjs` runs each task through plain Claude Code and through `/cox-mode` with the same words and scores both against hidden acceptance tests (pass rate, forbidden edits, scope creep, cost, time). Four starter tasks (bug fix, implied requirement, raw dump with a no-touch file, path-traversal trap); `--check-fixtures` proves every task fails at the start and passes with its reference fix.
- `security-pass` has checklists per stack (`stacks.md`): web front ends, Next.js, Angular, Node APIs, Python, Flutter and React Native.
- Name a playbook to skip routing: `/cox-mode bug-fix the export drops rows`.
- `skills/cox-mode/risk.mjs`: decides from the diff, not from judgement, whether a change needs the security pass and the adversary pass, and whether a bug fix fits the fast lane. Built-in risky paths and code patterns (auth, routes, uploads, dependencies, raw HTML, raw queries, money terms in added or removed lines) plus the blueprint's `security_paths` and `high_risk_paths`. A ruling may add a pass, never skip one.
- Bug-fix fast lane: a small fix with a confirmed cause skips the scout, planner, builder and QA agents; the independent review always stays.
- Evals score project checks (lint, types, architecture) separately from hidden tests, take hidden tests and reference fixes straight from commits in your own repo (`hidden.ref`, `solution.ref`, `overlay`), and time runs by the wall clock.

### Changed

- Guard hook parses shell commands like bash (quotes, `&&`/`||`/`;`/pipes, subshells, `$(…)` and backticks, heredocs, `bash -c`, `eval`, `sudo`/`env`/`xargs` wrappers, chained `cd`). It now blocks `rm` with flags in any order, a bare `git push` on the base branch (the branch is read from `.git`, worktrees included), `+refspec`, `-uf`, `--all`, `--mirror` and deleting the base, `find -delete` outside the project, secrets read by any command (`base64 .env`, `python -c "open('.env')"`, `curl -F f=@.env`), written by redirect or added to git, and `Grep` globs over secret files. Commit messages and heredoc bodies are no longer mistaken for flags or commands.
- `cox-mode` is shorter: delegation rules moved to `references/delegation.md`, read when the first agent starts.

### Fixed

- README version badge said 0.1.0.

## [0.2.0] - 2026-12-08

### Added

- `/readback`: dump a rough idea in your own words; the skill reads it back as a clear goal, the need behind it, what done looks like, constraints, what is out, its assumptions and up to 3 questions, and waits for confirmation before any work. The confirmed version is saved to `.plan/<slug>/brief.md` with your original words.
- `/cox-mode` runs a readback by itself when the request is a raw dump, at the Clarify step after the scout, so it adds no extra stop. Unattended runs log their reading as a ruling instead of waiting.

- Intent verdict: the final review now returns spec, quality **and intent** (does the result solve what `brief.md` says, for the person it names?). An intent ❌ is Critical and goes back to the person as one question: change the brief or the build. QA proves each "Done looks like" outcome the way a user meets it, and the PR's Why opens with the brief.
- Show it early: when a readback has a question a picture settles faster than words, it makes a throwaway prototype or sample output under `.plan/<slug>/evidence/prototype/` and asks "like this?".
- `.cox/blueprint/PRODUCT.md`: who the users are, what good looks like, the words you use, decisions made and things ruled out. `/blueprint init` drafts it; scout, readback and the final review read it.
- `docs/architecture.md`: diagrams of the components, the pipeline and the intent loop.
- `/pr-review <links…>`: reviews PRs against the project's blueprint, PRODUCT.md, the PR's description and linked issues and the code that depends on the change; spec, quality and intent verdicts; posts nothing until you say so.
- `/investigate`, `/triage`, `/sentry-triage`, `/babysit-pr` and `/teach-me` (any concept, taught at your level with your own code, with checks for understanding).
- Role skills `plan`, `build-slice`, `debug`, `review`, `prove` and `security-pass`: each role's method in one place. The agents load them (`Skill` tool), and Cox installs them for its bots by role.

### Changed

- Plans now live in a committed folder per goal: `.plan/<issue>-<slug>/` with `plan.md`, `decisions.md` (clarify answers, rulings, plan edits), `review.md` (review rounds) and `evidence/`. The PR carries the folder.
- The person can edit `plan.md` at any time. Before every stage, and before each builder starts, the factory compares it with `.agent-copy.md`, treats any difference as new instructions, logs a `Plan edit:` line and re-plans only what the edit touches. Edits override the factory's own rulings.
- `references/plan-template.md` is now `references/plan-folder.md`.

## [0.1.0] - 2026-12-08

First public release.

### Added

- `/cox-mode`: the factory entry point, with ten laws, a router, the default pipeline, the four stops and delegation rules.
- Worker contract (`worker.md`) that every subagent reads first, with a fixed report format.
- 11 playbooks: bug-fix, feature, wayfinder, ui, refactor, perf, quick, triage, babysit, autonomous, investigate.
- References: plan template, rulings ledger, evidence standard, capped review and fix loop, PR body.
- `/blueprint` with `init`, `lint`, `show` and `learn`, templates for `blueprint.yaml`, `ARCHITECTURE.md`, area docs and ADRs.
- Stack presets: angular, react, nextjs, react-native, flutter, node-api, python, generic.
- 7 agents: cox-scout, cox-planner, cox-builder, cox-reviewer, cox-qa, cox-security, cox-adversary.
- Guard hook (`hooks/guard.mjs`), dependency-free, reading `protected`, `generated` and `git.base` from the blueprint.
- `scripts/install.mjs` for project or global installs with short command names.
- Docs: installation, getting started, examples, writing a blueprint, troubleshooting.

[Unreleased]: https://github.com/kinleyrabgay/cox-factory/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/kinleyrabgay/cox-factory/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/kinleyrabgay/cox-factory/releases/tag/v0.1.0
