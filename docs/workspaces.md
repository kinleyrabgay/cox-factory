# Workspaces: one task, several repos

Most products are more than one repo: an API, a mobile app, an admin panel. A change like "let the admin upload a brand logo" touches two or three of them, and the hard part is the line between them: the field one side sends and the other expects.

A **workspace** lets one `/cox:mode` run change those repos together. It writes one plan with the contract between the repos spelled out, builds the provider's side of the contract first, builds the rest at the same time, proves the app against the API running from your working tree, and opens one PR per repo.

One repo works exactly as before. A workspace is the same pipeline with a list of repos, and a task that only needs one of them is a normal single-repo run.

- [Set it up](#set-it-up)
- [The workspace file](#the-workspace-file)
- [A run across repos](#a-run-across-repos)
- [Where you start decides what runs](#where-you-start-decides-what-runs)
- [What you get](#what-you-get)
- [Repos the factory must not change](#repos-the-factory-must-not-change)
- [Questions](#questions)

## Set it up

Put the repos next to each other in one folder, open Claude Code in that folder, and run the same setup command as always:

```
acme/                      ← open Claude Code here
  api/                     ← a git repo
  mobile/                  ← a git repo
  admin/                   ← a git repo
```

```
/cox:setup
```

There is one setup command. Where you run it decides what it does:

| You run it in | It does |
|---|---|
| a git repo | repo setup: that repo's blueprint and links, as before |
| a folder that holds git repos | workspace setup: lists the repos it found, asks which belong, works out which one calls which from the code, writes `.cox/workspace.json`, then offers to set up each repo that has no blueprint |
| a folder that already has a workspace file | shows only what changed: a new repo, a missing one, a repo without a blueprint |

`/cox:setup workspace` or `/cox:setup repo` forces one or the other. It shows you everything before it writes.

Added a repo later? Clone it into the folder and run `/cox:setup` again.

A monorepo (one git repo with many apps) is not a workspace. It is one repo with one blueprint.

## The workspace file

`.cox/workspace.json` in the workspace folder:

```json
{
  "repos": [
    { "name": "api",   "path": "api",    "provides": "GraphQL schema, src/schema.gql" },
    { "name": "app",   "path": "mobile", "consumes": ["api"] },
    { "name": "admin", "path": "admin",  "consumes": ["api"] },
    { "name": "infra", "path": "infra",  "mode": "read-only" }
  ]
}
```

| Key | Meaning |
|---|---|
| `name` | the short name used in plans and PRs |
| `path` | the repo's folder, inside the workspace folder |
| `consumes` | the repos this one calls. It sets the build order: `api` is built before `app` and `admin`, which are built at the same time |
| `provides` | one line on what other repos read from this one, and where it is defined (optional) |
| `mode` | `read-only` for a repo the factory may read but never change. Default: `build` |

Any number of repos. It holds names and paths only, never a token.

**Each repo keeps its own `.cox/blueprint/`**, committed in that repo. The API's rules apply to API code and the app's rules to app code; they are never merged. The workspace folder has no blueprint.

**Where the file lives.** If the workspace folder is just a folder on your machine, the file is yours; a teammate runs `/cox:setup` in their own folder. If the team keeps a small "workspace" repo that holds the clones (or submodules), commit the file there and everyone shares it.

Check it without Claude: `node <plugin>/scripts/lint.mjs <workspace folder>` checks the file and every repo's blueprint.

## A run across repos

Put each repo on the branch you want the work on (the factory never creates or switches branches), then start from the workspace folder:

```
/cox:mode #612 admin can upload a brand logo when creating a brand
```

```
cox:mode · feature · 2 repos (api → app) of 4 · 5 tasks · plan .plans/612-brand-logo/plan.md
goal: an admin can attach a logo when creating a brand · smallest change: one optional field, validated in the API
```

| Stage | What happens |
|---|---|
| Scout | one scout per repo that might be involved, at the same time. Each reports whether its repo needs a change, and the contract as it is today |
| Plan | **one plan** for all repos, with a `## Repos` table and a `## Contract` section: exactly what crosses between repos (names, types, optional or not, error codes, auth) and whether old and new versions can run together |
| ⛔ Approve | one stop. You read one file |
| Build | the task that lands the contract in the provider goes first and is reviewed straight away. Then the rest of the provider and every consumer build at the same time: tasks in different repos never share a file |
| Checks | each repo's own commands, from its own blueprint, after every wave |
| Verify | the factory starts the API from your working tree and proves the app against it. The final review reads every repo's diff and adds a fourth verdict, **contract**: do both sides match what the plan says, and does each consumer handle what the provider can now return? |
| Ship | one PR per repo, each linking the others, with the merge order |

Only the repos the task touches take part. In a workspace of five repos, a two-repo task scouts, checks and opens PRs in two.

## Where you start decides what runs

| You start `/cox:mode` in | You get |
|---|---|
| the workspace folder | a run across as many repos as the task needs. If it needs one, a normal single-repo run in that repo |
| a repo that belongs to a workspace | a run in that repo only. The scout may read the sibling repos to check the real contract. If the task needs a change in a sibling, you get a handoff file for it and a note to start from the workspace folder instead |
| a repo with no workspace | what you have today |

`/cox:lite` always works in one repo. Started in a workspace folder it asks which repo, and hands work that crosses repos to `/cox:mode`. `/cox:tasks` lists the boards of all the repos in one list.

## What you get

- **One plan folder while it runs**, in the workspace folder: `.plans/<slug>/` with `plan.md` (your edits still win), `decisions.md`, `review.md` and `evidence/<repo>/`.
- **The record in every PR.** At the end the plan, the decisions and that repo's evidence are copied into each repo's `.plans/<slug>/`, so each PR carries the whole story.
- **Linked PRs with a merge order**, in each PR body:

  ```
  Part of a change across repos
  - api: <PR url> — merge first
  - app: <PR url> — merge after api is deployed
  ```

- **An honest proof line.** If the API could not be started on your machine (no database, missing credentials), the cases that needed it are marked `manual-pending` and every PR says `Not proven end to end`, with what was missing. It never passes a cross-repo case against a mock.

## Repos the factory must not change

Mark a repo `"mode": "read-only"` when it belongs to another team, or is something like infrastructure that you want changed by hand. The factory reads it to learn the contract and never writes to it.

When a task needs a change there, you get `.plans/<slug>/handoff-<repo>.md`: the goal from that repo's side, the contract, acceptance criteria and test cases, complete enough to start from with no other context. Hand it to that team, or run `/cox:mode <that file>` in that repo yourself. The same file is written when you start inside one repo and the task turns out to need a sibling.

## Questions

**Does the guard still protect each repo?** Yes. Pushing to a base branch, protected files and generated files are checked against the repo a command runs in or a file belongs to, each with its own blueprint.

**The repos use different base branches.** Each repo's blueprint sets its own `git.base`.

**One repo is on `main`.** The run asks once, for all such repos together, before the first write. Switch them and say continue.

**Can it merge or deploy in order for me?** No. It stops at PRs and tells you the order. Merging is yours.

**Two tasks at once in the same workspace?** Give each run its own set of worktrees, as with a single repo: the factory works on the branches you set up.
