---
name: cox-factory
description: Hand larger coding work to the Cox software factory (a team of Claude bots that plans, builds, tests, verifies and opens a PR on its own branch). Use when the user asks to have Cox (or "the team", "the bots", "the factory") do something, to check on Cox goals, or to answer what Cox is waiting on.
---

# Cox software factory

Cox runs a team of bots in the user's repo: Planner, Developer, QA, Security Auditor and Team Lead. A **goal** goes: plan → the user's approval → build → security review → tests → proof of work → report, on its own git branch and folder, so the user's working copy is never touched. The `cox_*` MCP tools drive it.

## When to use it
- Work worth handing off: a feature, a bug fix with a reproduction, a refactor across files, a design to implement.
- Not for a quick edit you can make yourself in this session.
- The user can say which: "have Cox do it" means use it.

## How to drive a goal
1. Write a brief a teammate could act on: what, where (paths you know), why, and acceptance. Ask first if it's unclear.
2. `cox_goal_start` → `cox_goal_wait` (repeat while it's working; give one-line updates).
3. The plan is ready: show it and ask. `cox_goal_approve` only when the user agrees (or told you up front to approve plans, then pass `approve_plan: true` to `cox_goal_wait`). Changes go through `cox_goal_feedback`.
4. A bot asks a question: relay it, answer with `cox_inbox_answer`.
5. A tool approval: describe it; `cox_inbox_decide` only with the user's explicit decision. Calls held by the security gate are decided in the Cox web UI.
6. Done: summarise the report and `cox_goal_diff`, ask PR / draft / merge, then `cox_goal_ship`.

## Good to know
- Feedback after the build becomes a fix round for the Developer; pass `file` (path or path:line) when it's about one place.
- `cox_inbox` lists everything waiting across goals.
- Every result has an "Open in Cox" link to the web UI with the full timeline, diffs and proof.
- Cox picks the project from the folder Claude Code runs in (any repo of a multi-repo project works). Pass `project` (`<workspace>/<name>`) to target another one.
- The same actions exist in the terminal: `cox goal "…"`, `cox goal watch <id>`, `cox inbox`.
