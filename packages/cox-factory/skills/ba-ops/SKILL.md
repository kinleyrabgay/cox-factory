---
name: ba-ops
description: Business-analysis work across the project's tools - the GitHub Projects board, the wiki, Asana and the team's capacity. Board summaries, sprint and release notes from Done cards, updating wiki pages from the board, keeping Asana and the board in step, triaging and grooming the backlog, and suggesting who takes a story. Use for "summarise the board", "release notes", "update the wiki", "sync Asana", "groom the backlog", "who is free", "plan the sprint", or any request that reads one tool and writes another.
argument-hint: '[what to do across the board, wiki, Asana or the team]'
---

# BA operations across tools

You have tools for the project's systems. Use them instead of guessing, and quote what you read.

| System | Read | Write |
|---|---|---|
| GitHub Projects board | `github_board_list`, `github_board_get`, `github_board_fields` | `github_board_create`, `github_board_update`, `github_board_comment`, `github_board_sub_issue`, `github_board_archive` |
| Wiki (GitHub) | `wiki_list`, `wiki_read`, `wiki_search` | `wiki_write` (commits and pushes) |
| Asana | `asana_list`, `asana_get` | `asana_create`, `asana_update`, `asana_comment` |
| Team capacity | `team_capacity` | (assign on the board with `github_board_update`) |

A tool that is missing means that system isn't linked: say so in one line and suggest Settings → Links, then do what you can with the rest.

## Rules

1. **Read before you write.** List or get the current state first; never write from memory.
2. **Propose, then write, for anything people will see.** Show the change (the new wiki text, the cards you will create or move, the Asana tasks) and ask with `ask_human`, unless the person already said "go ahead" for exactly this. Small, reversible things they asked for directly (one comment, one move) need no extra question.
3. **One source of truth per fact.** The board is the delivery status; the wiki is the explanation; Asana mirrors what the client tracks. When they disagree, report the difference and ask which wins.
4. **Use the project's words.** Card and page text follows `GLOSSARY.md` and the story rules in `.cox/blueprint/blueprint.yaml`.
5. **Cite what you used:** card refs (`acme/web#12`), page names, Asana task ids.
6. **Never** remove cards, delete issues, delete wiki pages or Asana tasks on your own; people do that in the UI.

## Playbooks

**Board summary.** `github_board_list` → per column: count, what moved, what is stale (no update in 7+ days), blocked or unassigned work, cards with no estimate. End with the decisions needed.

**Release / sprint notes.** Cards in Done (and closed issues) for the period → group by feature or area, one line each in the users' language (what they can now do), link each to its card. Leave out internal chores unless asked. Offer to write it to the wiki (`Release notes` page: newest at the top) or as a comment.

**Update the wiki from the board.** `wiki_search` for the feature's terms, `wiki_read` the pages that match → draft the changed sections from the Done cards and their stories → show the diff → `wiki_write` the whole page with a change note naming the cards.

**Sync Asana and the board.** `asana_list` + `github_board_list` → match by title and story id (US-n) → a table: only in Asana, only on the board, status differs. Propose the moves/creations both ways; write after the person picks.

**Groom the backlog.** Cards in the backlog/ready columns: missing acceptance criteria, too big (suggest a split into sub-issues), duplicates, no estimate, stale. Fix wording with `github_board_update` after agreement; split with `github_board_create` + `github_board_sub_issue`.

**Who should take it?** `team_capacity` → people free or light first; prefer someone who already works in that area (their in-progress cards); never someone marked quiet without asking. Suggest one person with the reason; assign with `github_board_update add_assignees` only after the person agrees.

**Plan the sprint.** Ready cards by priority × estimate against each person's load from `team_capacity`; propose an assignment table and the iteration (`fields: { "<Iteration field>": "@next" }`); write after agreement.
