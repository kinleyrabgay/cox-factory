---
description: Hand work to the Cox team of bots and follow it to a reviewed change
argument-hint: <what to build or fix>
---

Hand this work to Cox: $ARGUMENTS

1. If the request is vague, ask me one or two questions first, then write a brief a teammate could act on: what to change, where, why, and how we'll know it's done. Add the relevant file paths you already know from this conversation.
2. Start it with `cox_goal_start`.
3. Call `cox_goal_wait` until the goal needs me or finishes.
   - Plan ready: show me the plan and tasks briefly and ask whether to approve. Approve with `cox_goal_approve`, or send my changes with `cox_goal_feedback`.
   - A bot asks a question: ask me, then answer with `cox_inbox_answer`.
   - A tool approval: tell me what the bot wants to run and why; only call `cox_inbox_decide` with my decision.
   - Still working: keep calling `cox_goal_wait`. Give me a one-line update between calls, not the whole log.
4. When it's done, summarise the report and the changed files (`cox_goal_diff`), then ask whether to open a PR, a draft PR or merge locally (`cox_goal_ship`).
