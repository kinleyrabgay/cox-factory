---
name: investigate
description: Answer a read-only question about the codebase - how does X work, why is it built this way, where does Y happen, is Z a problem - with a direct answer first and every claim backed by file:line, history or something you ran. No edits. Use for "how does", "why does", "where is", "explain", "is this a bug" questions.
argument-hint: '[your question about the codebase]'
---

# Investigate

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

A read-only question. You change nothing in the repo.

1. **Trace** the path the question is about, following the layers in `.cox/blueprint/ARCHITECTURE.md` when there is one (for example route → handler → service → query). Cite `file:line` for each step.
2. **History** for "why" questions: `git log -S '<symbol>'`, `git blame -L`, and the PRs and issues that introduced or changed it (`gh pr view`, `gh issue view`). Quote what the authors wrote. Mark your own reading as inference, and say what the record does not answer.
3. **Settle facts by running something** when you can do it without side effects: a probe script in a temp folder, a single test, a read-only query. Evidence beats argument.
4. **Answer:**
   - The direct answer in one to three sentences.
   - The trace (`file:line` steps).
   - The evidence (commands and the output lines that prove it).
   - If you found a real problem: say so plainly, and name the skill that would fix it (`debug` for a bug, `plan` for a change).
