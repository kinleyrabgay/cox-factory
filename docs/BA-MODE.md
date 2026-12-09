# Cox for business analysts (BA mode)

BA mode is a second product inside Cox for business analysts. It covers the work around delivery that is not code: turning notes into user stories, keeping the GitHub board, the wiki and Asana in step, and knowing who on the team has room for more. An AI **Business Analyst** works across all of these tools for you. A **Story Reviewer** checks every story before anyone builds from it.

BA mode never writes code. It runs from the same `cox` install as the developer UI. A project is either `dev` (the software team) or `ba`, and the two never mix.

- [Quick start](#quick-start)
- [Concepts](#concepts)
- [The pages](#the-pages)
- [A day with BA mode (worked example)](#a-day-with-ba-mode-worked-example)
- [The AI: bots, tools and playbooks](#the-ai-bots-tools-and-playbooks)
- [Terminal reference](#terminal-reference)
- [Architecture](#architecture)
- [Files and where data lives](#files-and-where-data-lives)
- [Safety and permissions](#safety-and-permissions)
- [Caching and speed](#caching-and-speed)
- [Troubleshooting](#troubleshooting)

---

## Quick start

### 1. Requirements

| Need | Why | Check |
|---|---|---|
| Node.js 20+ | runs Cox | `node -v` |
| Claude Code, signed in | the bots run on it | `claude --version` |
| GitHub CLI, signed in **with the `project` scope** | board, issues, wiki, team capacity | `gh auth status` · add the scope with `gh auth refresh -s project` |
| git | wiki pages are a git repo | `git --version` |
| Asana personal access token (optional) | the Asana page and tools | create one at https://app.asana.com/0/my-apps |

The folder does not need to be a git repo.

### 2. Create a project

```bash
mkdir -p ~/Desktop/clients/acme && cd ~/Desktop/clients/acme
cox init --mode ba          # writes .cox/ for business analysis (2 bots, BA blueprint)
cox start                   # opens the BA UI at http://localhost:<port>/#/ba
```

You can also do it in one step from anywhere: `cox ba project new acme` (creates `~/Desktop/acme`) or `cox ba project add <existing-folder>`. To switch an existing project, run `cox mode ba`. `cox mode` on its own shows the current mode.

### 3. Link your tools

Paste the URLs into **Settings → Links** in the UI, or link them from the terminal:

```bash
cox ba link https://github.com/orgs/acme/projects/3      # GitHub Projects board → Board page
cox ba link https://github.com/acme/web                  # repo the stories become issues in
cox ba link https://github.com/acme/web/wiki             # any repo's wiki → Wiki page
cox ba link https://app.asana.com/0/1201234567890/list   # Asana project → Asana page
cox ba asana token                                       # asks for the Asana token, stores it locally
cox ba links                                             # what is linked
```

Cox works out each link's kind from the URL. Kinds: GitHub board, repo and wiki; Asana; Jira; Linear; Trello; Confluence; Notion; Google Drive; SharePoint; Figma; Miro; Slack; Teams; any other URL. The **first GitHub board** becomes the Board page. The wiki can belong to any repo, not only this project's. You can link several wikis.

### 4. Try it

- **Board:** your GitHub Projects board, which you can edit.
- **Team:** who is free and who is overloaded.
- **Chat → "Summarise the board":** the Business Analyst reads the board and reports back.
- **Stories:** paste a client email and get user stories that have been reviewed and are ready to publish.

---

## Concepts

| Term | Meaning |
|---|---|
| **Project** | A folder with `.cox/` in it and `mode: "ba"` in `.cox/config.json`. It is the workspace for one product or client. Switch projects from the rail on the left, or with `cox ba project open <name>`. |
| **Links** | The project's tools (board, repos, wikis, Asana, docs, designs, channels), saved in `.cox/config.json`. |
| **Requirements pack** | `R-<n>`: the stories written from one request, saved as markdown in `.cox/requirements/`. |
| **Story** | `US-<n>` inside a pack: *As a … I want … so that …* with Given/When/Then criteria, unhappy paths, business rules, out of scope and open questions. |
| **BA blueprint** | `.cox/blueprint/`: how this team writes stories. It holds the rules (`STORY-1`…), the definition of ready, `PRODUCT.md` (users and goals), `GLOSSARY.md` (the words to use) and area notes. The bots read it and cite rule ids. |
| **Hand-off** | Sending a board card to the Business Analyst with an action such as *Update the wiki*, *Write stories*, *Groom*, *Summarise*, *Release notes* or *Mirror in Asana*. |

---

## The pages

| Page | What it does |
|---|---|
| **Stories** | Paste a note, an email or a call transcript and press Write. The Business Analyst writes a pack. The Story Reviewer checks each story against your rules (two rounds at most), and the analyst fixes what it finds. **Publish** puts each story on the board as an issue in the linked repo (or as a draft card) or in Asana. Publishing again updates the same cards instead of creating duplicates. If a pack fails, **Run again** retries it. |
| **Board** | The GitHub Projects board, fully editable. Create drafts and issues, and edit every field (status, priority, sprint or iteration, dates, estimates). It supports drag and drop, assignees, labels, milestones, comments with `@mentions`, sub-issues, close and reopen, archive and remove, and bulk actions on selected cards. The card details float over the board. By default it shows open cards only; turn on closed cards in the board settings. |
| **Team** | Who has work and who is free, in a **List** or **Grid** view. You can filter by load. Drag an unassigned card onto a person to assign it. You are asked to confirm if that person is busy or overloaded. |
| **Wiki** | The linked GitHub wikis. Read, search all pages, edit with a live preview (**Save to GitHub** commits and pushes), create and delete pages. |
| **Asana** | The linked Asana projects, laid out by section. Create, move, assign and comment on tasks, set due dates, and mark tasks done. |
| **Chat** | The Business Analyst. Quick actions sit above the message box. **New chat** starts a fresh conversation. **History** lists earlier conversations: you can open one read-only, delete it, delete several at once, or clear all. The last conversation comes back after a restart. |
| **Settings** | Links, appearance, models, bots and usage, in the same layout as the developer UI. |

### How Team decides who is free

People are **everyone assigned to a card on the linked board**. The numbers come from GitHub:

| Number | Source |
|---|---|
| in progress | their open cards on **this board** in an active column (`progress`, `doing`, `review`, `wip`, `develop`, `testing`, `qa`) |
| open PRs | their open, non-draft PRs **across the org** |
| reviews | open PRs **across the org** waiting for their review |
| issues | open issues assigned to them **across the org** (not only this board) |
| active 14d | issues and PRs they touched in the last 14 days (marked *quiet* if 0) |

**Load:**
- **Free:** no open issues and nothing active.
- **Light:** at most 1 active item, at most 5 issues and at most 3 reviews.
- **Busy:** at most 3 active items, at most 15 issues and at most 10 reviews.
- **Overloaded:** more than that.

"Active" means in-progress cards plus open PRs. Expand a person to see the reasons and their open work outside this board. If the board has a number field named like *estimate*, *points*, *size* or *effort*, its total is shown too.

---

## A day with BA mode (worked example)

The examples use a made-up client, **Acme**, which wants invoice exports.

**1. A client email becomes stories.** On **Stories**, paste:

> Hi, our finance team needs to download all invoices for a month as a spreadsheet. Only admins should be able to. Large months time out today.

or from the terminal:

```bash
cox ba "Finance admins export a month of invoices as CSV; only admins; large months must not time out" --title "Invoice export"
```

The Business Analyst reads back what it understood and asks only the questions that change the story, each with a suggested default. It then writes `R-3` with, for example:

```markdown
### US-1 Export a month of invoices
As a finance admin, I want to download all invoices of a month as CSV, so that I can reconcile them in our spreadsheet.

Acceptance criteria
- Given I am a finance admin, when I choose March 2026 and Export, then a CSV with one row per invoice downloads.
- Given a month with 50,000 invoices, when I export, then I get the file by email within 10 minutes instead of a timeout.

Unhappy paths
- Given I am not an admin, when I open Invoices, then I do not see Export.
…
Open questions
- Which currency format do totals use (STORY-4)?
```

The Story Reviewer flags anything that breaks your rules, for example "*US-2 says 'the user' (STORY-2)*". The analyst fixes it, and the pack is marked ready.

**2. Publish to the board.**

```bash
cox ba publish R-3                 # issues in the linked repo, added to the board as Backlog
cox ba publish R-3 --story US-1    # just one story
cox ba publish R-3 --asana --section "To do"   # or as Asana tasks
```

**3. Find someone for it.** On **Team**, Alifchow shows as *Light*. Drag the new card from **Unassigned** onto them, or ask in **Chat**: *"Who is free?"* The analyst calls `team_capacity`, suggests a person with the reason, and assigns only after you agree.

**4. Keep the wiki current.** Open the card on **Board**, choose **Hand off → Update the wiki**, and send it. The analyst searches the wiki, drafts the changed section, shows you the diff, and commits with `wiki_write` once you say yes. The commit message names the card.

**5. Friday: release notes.** In **Chat**, choose **Release notes from Done**. The analyst groups the Done cards by feature, writes them in your users' language, and offers to put them on the wiki's *Release notes* page.

**6. Keep Asana in step for the client.** Choose **Sync Asana with the board**. You get a table of what is only in Asana, what is only on the board, and where the status differs. You pick the changes, and the analyst makes them.

---

## The AI: bots, tools and playbooks

### Bots (`.cox/bots/`)

| Bot | Role | Does | Never |
|---|---|---|---|
| **Business Analyst** (`BA`) | `analyst` | Reads back the request, writes stories, splits big ones, keeps `PRODUCT.md` and `GLOSSARY.md` current, and works across board, wiki, Asana and team | Writes code, runs shell commands, builds, or deletes cards, pages or tasks on its own |
| **Story Reviewer** (`SR`) | `story-reviewer` | Gives each story a verdict (*ready* or *not ready*) with findings tied to rules (`STORY-n`, INVEST, the request) | Rewrites stories. It says what is wrong, and the analyst fixes it. |

### Tools the analyst gets (only for tools that are linked)

| System | Read | Write |
|---|---|---|
| GitHub board | `github_board_list`, `github_board_get`, `github_board_fields` | `github_board_create`, `github_board_add`, `github_board_update`, `github_board_comment`, `github_board_sub_issue`, `github_board_archive` |
| Wiki | `wiki_list`, `wiki_read`, `wiki_search` | `wiki_write` (commit and push) |
| Asana | `asana_list`, `asana_get` | `asana_create`, `asana_update`, `asana_comment` |
| Team | `team_capacity` | assigning is done with `github_board_update` |

### Skills

- **`ba-ops`:** the cross-tool playbooks. Summarise the board, release notes, update the wiki from the board, sync Asana, groom the backlog, who should take it, plan the sprint. The rules are: read before writing, show the change and then write, cite card refs and page names, and never delete.
- **Story skills:** `discover`, `user-stories`, `story-review`, `process-map`, `gap-analysis`, `acceptance`, `readback`, `triage` and `teach-me`. In chat, type `/` to pick one.

### Example prompts

```text
Summarise the board: what is blocked or stale, and what needs a decision this week.
Groom the Backlog column: missing acceptance criteria, too big, duplicates.
Who should take acme/web#5784? Don't assign yet.
Plan next sprint from Ready cards against everyone's load.
Update the "Invoices" wiki page from the cards done this sprint. Show me the diff first.
Write user stories from these meeting notes: …
```

---

## Terminal reference

Every UI action can also be done in the terminal (`cox <command> --help` has the details).

```bash
# projects and mode
cox init --mode ba | cox start --mode ba     # set up a BA project
cox mode [dev|ba]                            # show or switch
cox ba project ls|new <name>|add <folder>|open <name>|rm <name>

# links
cox ba links | cox ba link <url...> [--label] | cox ba unlink <url>

# requirements packs
cox ba "<idea>" [--title] [--no-wait]        # write a pack
cox ba [list] | show <id> | edit <id> | rm <id>
cox ba review <id>                           # run the Story Reviewer again
cox ba retry <id>                            # rewrite a failed pack
cox ba publish <id> [--repo o/r] [--draft] [--story US-1 US-2] [--asana --section <name>]
cox ba goal <id>                             # (dev projects) hand the pack to the build team

# Asana
cox ba asana token | tasks | new <name> | edit <task> | comment <task> <text>

# GitHub board (shared with dev mode)
cox github new | edit | move | comment | …
```

Add `--project <workspace>/<name>` to act on a saved project from any folder, and `--json` for machine-readable output.

---

## Architecture

```
┌──────────────────────── Browser: one Next.js app (static export, hash routes) ────────────────────────┐
│  #/…    dev UI (unchanged)                    #/ba/…  BA shell (own store, sidebar, pages)              │
│                                               Stories · Board · Team · Wiki · Asana · Chat · Settings  │
│        zustand stores ── localStorage SWR cache (instant reload, then revalidate)                      │
└──────────────┬──────────────────────────────────────────────┬──────────────────────────────────────────┘
               │ REST (/api/…)                                │ WebSocket (live events, chat, statuses)
┌──────────────▼──────────────────────────────────────────────▼──────────────────────────────────────────┐
│  Cox server (Node, Hono)                                                                                │
│   routes: /ba/projects /ba/links /ba/capacity /ba/wiki /ba/asana /ba/chats /github/* /requirements      │
│   services (src/server/ba/):                                                                            │
│     capacity.service   ── gh GraphQL: batched search, 3 in parallel, split on 502 ── cache 10 min       │
│     wiki.service       ── git clone/pull/commit/push of <repo>.wiki (one pull at a time per wiki)       │
│     asana.service      ── Asana REST with the stored token ── cache: projects 10 min, tasks 2 min       │
│     chat-history       ── reads/rewrites the run logs (.cox/runs/*.jsonl)                               │
│     stories / projects ── requirements packs, publish to board or Asana, BA project list                │
│   GitHub: GhCliClient (`gh api graphql --input -`) + GithubBoardEditor (Projects v2 mutations)          │
│   Hub: realtime fan-out + one JSONL log per run · Team: runs bots on Claude Code                        │
│   BaToolHolder: gives BA bots github_board_* / wiki_* / asana_* / team_capacity (only what is linked)   │
│   Guard: analyst may write only .plans/, .cox/requirements/, .cox/blueprint/, .cox/wiki/                │
└──────────────┬──────────────────────────┬───────────────────────────┬──────────────────────────────────┘
               │ gh CLI (your login)      │ git (wiki clones)         │ HTTPS (Asana API)
           GitHub Projects/Issues     GitHub wikis                  Asana
```

**How a story gets written:**
1. Stories page (or `cox ba "<idea>"`) sends `POST /requirements`.
2. The Business Analyst runs the `discover` and `user-stories` skills against the blueprint.
3. The Story Reviewer reviews the pack. If any story is *not ready*, the analyst fixes it and the reviewer checks again (two rounds at most).
4. The pack is saved to `.cox/requirements/R-n-*.md`.
5. **Publish** creates or updates issues or drafts, adds them to the board with status Backlog or Ready (from the blueprint), and records the card ids in the pack so later publishes update the same cards.

**How a hand-off runs:**
1. On a board card, **Hand off → action** sends the card, the action and your note to the analyst.
2. The analyst follows the matching `ba-ops` playbook: read, propose, `ask_human`, then write.

**Chat history:**
1. Every event is appended to `.cox/runs/<start-time>.jsonl`.
2. A conversation is one bot's chat between **New chat** resets within one log.
3. At start, BA projects restore each bot's latest conversation into the live chat. The bot's Claude session also resumes, so what you see matches what the bot remembers.
4. Deleting a conversation removes its events from the log with an atomic rewrite.

**Source map:**

| Area | Path |
|---|---|
| BA templates (`init --mode ba`) | `templates/ba/` |
| Link kinds | `src/shared/ba/links.ts` |
| Services | `src/server/ba/` (`capacity`, `wiki`, `asana`, `stories`, `chat-history`), `src/core/ba/projects.ts` |
| Routes | `src/server/http/routes/{ba,wiki,asana,chat-history,github-edit}.routes.ts` |
| Bot tools | `src/server/agents/tools/{board,wiki,asana,capacity}.tools.ts` |
| Board editing | `src/server/github/board-editor.ts` |
| CLI | `cox ba …`, `cox mode`, `cox github …` (`src/cli/commands/`) |
| Web | `web/features/ba/` (shell, pages, stores), `web/features/github/` (board, shared with dev) |
| Skills | `packages/cox-factory/skills/{ba-ops,story-review,…}` |

---

## Files and where data lives

```
acme/
└─ .cox/
   ├─ config.json            mode: "ba", links, model, port            (commit)
   ├─ bots/                  Business Analyst, Story Reviewer           (commit)
   ├─ blueprint/             blueprint.yaml (STORY rules, ready), PRODUCT.md, GLOSSARY.md, areas/  (commit)
   ├─ requirements/          R-n-*.md packs                             (commit)
   ├─ github/                board connection
   └─ runs/                  local only, never committed
      ├─ <time>.jsonl        event log per server run (chat history)
      ├─ wiki/<owner-repo>/  wiki clones
      ├─ capacity.json       Team cache
      ├─ github-items.json   board cache
      ├─ secrets.json        Asana token (file mode 600)
      └─ sessions.json       bot → Claude session (resume)
```

Your GitHub access comes from `gh` (your own login). Tokens stay on your machine. Nothing is sent anywhere except GitHub, Asana and Claude.

---

## Safety and permissions

- **No code, enforced.** Cox's approval gate lets the analyst write only markdown under `.plans/`, `.cox/requirements/`, `.cox/blueprint/` and `.cox/wiki/`. It has no shell. Board, wiki and Asana changes go through the tools above.
- **Shows the change before writing.** The `ba-ops` rules make the analyst show the change and ask (`ask_human`) before anything people will see. Small, direct requests such as "comment this" are the exception.
- **Never deletes on its own.** Removing cards, deleting issues, wiki pages or Asana tasks is done by people in the UI, and the UI asks for confirmation.
- **Assigning busy people needs confirmation.** On Team, dropping a card on someone busy or overloaded asks first.
- **Audit.** Deletes, chat-history deletes and board edits are written to `.cox/runs/audit.jsonl`.
- **Owner-only.** The BA routes (links, wiki, Asana, chat history, projects) answer only the project owner, not teammates who join the shared team room.

---

## Caching and speed

| What | First load | After that |
|---|---|---|
| Board | open cards only (for example 181 instead of 1,444) | cached locally; **Refresh** reloads |
| Team | board people at once (*partial*); org-wide numbers fill in | shown at once from cache; refreshed in the background after 10 min |
| Wiki | clones the wiki once | pages listed from the local clone at once; pulled in the background when the clone is over 2 min old |
| Asana | projects and tasks from the API | projects cached 10 min, tasks 2 min. Any change you make clears it. **Refresh** fetches fresh. |
| All BA pages | — | the browser keeps the last data it showed and displays it at once after a reload |

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Board is empty or says "not connected" | `gh auth refresh -s project`, then link the board URL (`cox ba link https://github.com/orgs/<org>/projects/<n>`). |
| Team says "Link a GitHub board or repo first" | Link a board, or at least a repo. Without a board, people come from the repos' assignable users. |
| A wiki shows "has no wiki pages yet" | That repo's wiki is empty. Create the first page on GitHub (Wiki tab), then press sync. |
| A wiki save says it conflicts | Someone changed the page on GitHub. Sync, then edit again (Cox retries a rebase once on its own). |
| Asana page says "Connect Asana" | `cox ba asana token`, or paste the token in the Asana page. |
| A pack failed | Open it on Stories and press **Run again**, or `cox ba retry R-n`. |
| The chat is empty after a restart | Only BA projects restore chats. Check `cox mode`. Earlier chats are under **History**. |
| `cox ba` commands go to the wrong project | Run them inside the project folder, or add `--project <workspace>/<name>`. |
