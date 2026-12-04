---
description: Ship a finished Cox goal as a PR, a draft PR, or a local merge
argument-hint: <goal id> [pr|draft|merge]
---

Ship Cox goal $ARGUMENTS.

Call `cox_goal_status` and `cox_goal_diff` for the goal. If it isn't done, say what state it's in and stop. Otherwise show me the report's key points and the changed files, then ship it with `cox_goal_ship`: use the mode I gave (pr, draft or merge); if I didn't give one, ask. Give me the PR link at the end.
