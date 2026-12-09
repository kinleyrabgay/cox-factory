# cox-ba

Business analysis for any product team, inside Claude Code. Turn requests into requirements, write and review user stories, map processes, find gaps, check finished work like the client would, and keep the board, wiki and Asana in step. **No code**: every skill writes markdown only.

cox-ba is separate from [cox-factory](../README.md) (developers and QA). Install one or both; neither depends on the other.

## Install

Requires [Claude Code](https://code.claude.com). For board and wiki work: the [GitHub CLI](https://cli.github.com) (`gh auth login`, and `gh auth refresh -s project` for Projects boards). For Asana: the official Asana MCP server.

```
/plugin marketplace add kinleyrabgay/cox-factory
/plugin install cox-ba@cox-factory
```

Restart Claude Code, then in your product's repo:

```
/cox-ba:setup
```

## What setup creates

Committed with the repo, so the whole team shares it:

```
.cox/
  links.json            # board, wiki and Asana links (links only, never tokens)
  ba/
    ba.yaml             # story rules (STORY-n), story template, definition of ready
    PRODUCT.md          # who uses it, what good looks like, what we said no to
    GLOSSARY.md         # the business's words
    areas/              # one note per part of the product
    requirements/       # R-<n>-<slug>.md, one per request or feature
```

Setup drafts these from your README, docs and issues, marks what it inferred, and writes only after you confirm. It never overwrites files your team wrote.

## Skills

| Skill | What it does |
|---|---|
| `/cox-ba:setup` | Creates `.cox/ba/` and the BA links, drafted from what the repo already says. |
| `/cox-ba:discover` | Turns a request or client note into a requirements document: problem, users, as-is/to-be flow, user stories with Given/When/Then criteria, business rules with sources, out of scope, open questions. |
| `/cox-ba:user-stories` | Writes or fixes stories: a specific user, a real benefit, checkable criteria, unhappy paths, split well, checked against INVEST. |
| `/cox-ba:story-review` | Ready / not ready per story, with findings citing your story rules (`STORY-n`), INVEST or the original request. |
| `/cox-ba:process-map` | Maps a process as-is and to-be as a mermaid swimlane with pain points and a step table. |
| `/cox-ba:gap-analysis` | Compares today with a spec, document or reference product: each gap with impact, MoSCoW priority and the story that closes it. |
| `/cox-ba:acceptance` | UAT: checks finished work against the requirements story by story, like the client, and ends with a pass/fail verdict and actionable gaps. |
| `/cox-ba:ba-ops` | Board summaries, release notes, wiki updates, Asana sync, grooming, sprint planning and who takes what, through `gh` and the Asana MCP server. Shows every change before writing it. |

## Agent

| Agent | Job |
|---|---|
| `ba-analyst` | Requirements, story review and acceptance; never writes code. |

## Your story rules

`.cox/ba/ba.yaml` is yours to edit. Each rule has an id, a level (`block` stops a story from being ready, `warn` is reported) and the rule in plain words:

```yaml
rules:
  - id: STORY-1
    level: block
    rule: "Every acceptance criterion is Given/When/Then with an observable result a tester can check."
```

## License

MIT. See [LICENSE](../LICENSE).
