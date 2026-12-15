# Workspaces: one task across several repos

A **workspace** is a folder that holds the repos a product is made of (an API, an app, an admin panel…), with `.cox/workspace.json` listing them. Started from that folder, one `/cox:mode` run can change several repos together: one plan, one contract, proof against the real provider, and one PR per repo.

One repo is the same pipeline with a list of one. Everything in this file applies only when a workspace file exists; without one, nothing changes.

## Which kind of run is this?

Run this once, at step 0, before loading a blueprint:

```bash
node <mode skill folder>/workspace.mjs
```

| `kind` | Meaning | What to do |
|---|---|---|
| `none` | no workspace file here or above | the normal single-repo run; stop reading this file |
| `workspace` | you are in the workspace folder | follow this file |
| `member` | you are inside one repo of a workspace | a single-repo run in this repo; see "Run from inside one repo" |

`problems` not empty: show them and stop. They are fixed in `.cox/workspace.json` (or with `/cox:setup`), not worked around.

## The file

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
| `name` | short name used in plans, briefs and file names (lowercase, digits, dashes) |
| `path` | the repo's folder, relative to the workspace folder and inside it |
| `consumes` | the repos whose contract this one calls. It sets the build order: a provider is built before its consumers |
| `provides` | one line on what crosses to other repos and where it is defined (optional; it tells scouts where to look) |
| `mode` | `build` (default) or `read-only`: the factory reads it but never writes to it; work it needs becomes a handoff brief |

The workspace folder may be a plain folder or a git repo of its own. Paths, links and names only: never a token.

## Rules that hold for the whole run

1. **Every repo keeps its own blueprint.** A repo's rules, commands, surfaces, `protected` and `generated` paths apply inside that repo and nowhere else. Never merge blueprints, and never put one repo's rules in another repo's brief.
2. **Every path a skill names is relative to a repo.** `.cox/blueprint/…`, blueprint globs, `commands` and file paths in the plan all belong to one repo. Say which: write paths in the plan as `<repo>:<path>` (`api:src/brand/brand.service.ts`).
3. **Every command runs from its repo's folder.** Start each shell call with `cd <repo abs path> && …`, or use `git -C <repo abs path>`. The folder a shell call starts in is not guaranteed, so never rely on an earlier `cd`.
4. **Branches are still the person's, in every repo.** Before the first write, read `branch`, `onBase` and `dirty` for each repo the task touches:
   - on its base branch → stop once and ask for all such repos in one message: `api and app are on their base branch. Commit there, or will you switch them first? [recommended: switch]`;
   - uncommitted changes the run did not make → say which repos and ask whether to continue.
   Never create or switch a branch in any repo.
5. **A `read-only` repo is never written to.** Not its code, not its `.plans/`. Read it to learn the contract; hand its work over (see "Handoff").
6. **Only touched repos take part.** A workspace of five repos and a task that needs two is a two-repo run. The other three are not scouted, checked or opened.

## The pipeline, with repos

Each stage is the one in `SKILL.md`; this is what a workspace adds.

| Stage | What changes |
|---|---|
| Intake | Read the issue wherever it lives. From the request and each repo's `provides`, name the repos that are **candidates**; when it is unclear, every `build` repo is a candidate for the scout only |
| Scout | One `cox-scout` per candidate repo, all started together (max 3 at once), each with that repo's path and blueprint. Each ends its brief with `Touched: yes \| no — why` and, for a provider, the contract as it is today with `file:line` |
| Clarify | Unchanged. One readback for the whole task, never one per repo |
| Plan | One plan for all repos: `## Repos`, `## Contract`, every task tagged with its repo, a Repo column in `## Waves` (templates below). The planner gets every touched repo's scout brief and blueprint path |
| ⛔ Approve | One stop. The route line names the repos: `cox:mode · feature · 2 repos (api → app) · 5 tasks` |
| Build | Waves follow the build order (below). Each builder gets one task in one repo |
| Task review | Unchanged, plus: **the contract task always gets a task review**. Everything else is built on it |
| Verify | QA proves consumers against the provider running from this working tree. The final reviewer reads every repo's diff and `## Contract`, and returns one extra verdict: **contract** |
| Docs | Per repo, only where that repo's docs change |
| Ship | One PR per touched repo, linked to each other, with the merge order |

**One touched repo.** When the scouts show only one repo is touched, say so (`cox:mode · feature · 1 repo (app) of 3`) and run the normal single-repo pipeline with that repo as the project: plan folder in that repo, every command from its folder. Nothing else in this file applies, except rules 3 and 4.

## Build order and waves

`order` from `workspace.mjs` lists groups: providers first, repos in one group independent of each other. Limit it to the touched repos.

1. **Contract first.** The first wave holds the task that lands the contract in the provider: the schema, DTO, route, event or type that other repos read. It is reviewed before anything is built on it (`fix-loop.md`).
2. **Then everything that only needs the contract.** The provider's remaining tasks and every consumer's tasks share waves freely: two tasks in different repos never share a file. Tasks in the same repo still need disjoint files to share a wave (`delegation.md`, "Build waves").
3. **At most 3 builders at once**, across all repos.
4. **Generated clients.** When a consumer reads the contract through generated code (a GraphQL or OpenAPI client), its first step is that repo's `commands.generate`, run against the provider from this working tree. That needs the provider running or its schema file on disk; when neither is possible, the consumer's builder writes against `## Contract` and the plan says the generate step is pending.

**After each wave**, per repo that had a task in it: that repo's blueprint checks (`checks.mjs --set fast --repo <path>`), then one commit per task by path, in that repo (`git -C <repo> add <paths>`, `git -C <repo> commit`). The next wave starts only when every repo of this wave is green.

**A parallel wave across repos** uses the same "Parallel wave" brief block. A builder that is alone in its repo for this wave may run that repo's full commands; it still does not commit.

## Briefs

Every agent's brief in a workspace run adds these lines right after the `worker.md` line, with real values:

```
Workspace run. Your repo: <name> at <absolute path>.
- Work only inside that folder. Start every shell command with: cd <absolute path> &&
- Blueprint: <absolute path>/.cox/blueprint/ — this repo's rules only. Rules of other repos do not apply to your code.
- Plan folder: <workspace abs path>/.plans/<slug>/ — paths in it are written <repo>:<path>; yours start with <name>:
- Other repos (read only, never edit): <name> at <abs path> — <what you may need from it, e.g. "the contract in src/schema.gql">
```

QA, the final reviewer, security and the adversaries read several repos. Their brief lists every touched repo with its path, its blueprint path and its diff file, and says which repo each test case belongs to.

## The plan folder

During the run there is **one** plan folder, in the workspace folder: `<workspace>/.plans/<slug>/`. It is the only copy the person edits and the only one agents read.

```
<workspace>/.plans/612-brand-create/
  brief.md  plan.md  decisions.md  review.md  .agent-copy.md
  handoff-<repo>.md               # only for read-only repos
  evidence/
    timing.txt  contract.txt      # shared
    api/                          # per repo: checks, risk.json, diff, red output
    app/                          # … and its screenshots
```

`plan.md` gains two sections after `## Seams`, and a column:

```markdown
## Repos

| Repo | Role in this change | Branch | Tasks |
|------|---------------------|--------|-------|
| api | adds `createBrand.logoUrl`, validates it | feat/brand-logo | 1, 2 |
| app | sends the logo, shows the error | feat/brand-logo | 3, 4 |
| infra (read-only) | needs a bucket CORS rule | — | handoff |

## Contract

<What crosses between repos, exact enough to build against from either side. One block per change:>

- **`api` → `app`** · GraphQL mutation `createBrand(input: CreateBrandInput!)`
  - new field `CreateBrandInput.logoUrl: String` (optional, max 2048, https only)
  - new error `BRAND_LOGO_INVALID` when the URL fails validation
  - defined in `api:src/brand/dto/create-brand.input.ts` · read in `app:src/gql/` (generated)
- **Compatibility:** <can the old consumer run against the new provider, and the new consumer against the old provider? This decides the merge order.>
```

`## Waves` gets a `Repo` column after `Wave`. Phases name files as `<repo>:<path>`. Every test case names its repo in the Case column, and a case that needs two repos running is level `e2e` or `manual` and says so: `app + api: create a brand with a logo`.

**A contract edit by the person** (law 8) reopens every task that reads the changed part, in every repo.

**At Ship**, copy the record into each touched repo so every PR carries it: `<repo>/.plans/<slug>/` gets `brief.md`, `plan.md`, `decisions.md`, `review.md`, the shared evidence files and that repo's `evidence/<repo>/` files (flattened into `evidence/`). Never copy `.agent-copy.md`. When the workspace folder is a git repo, commit its `.plans/<slug>/` there too, on its current branch; when it is a plain folder, the copies in the repos are the record.

## Risk and checks

`risk.mjs` runs once per touched repo: `node <mode skill folder>/risk.mjs --repo <repo abs path>`, output to `evidence/<repo>/risk.json`. A pass that any repo asks for runs, on the diff of the repo that asked. The adversaries get every repo's diff when the risk is on the contract (auth, money, permissions crossing the boundary).

Complexity for the whole run is the highest of its repos.

## Verify across repos

1. **Freeze every repo:** record each `HEAD`, write one diff file per repo (`evidence/<repo>/diff.patch`).
2. **Start the providers** from this working tree, using each provider blueprint's `commands.dev` and whatever it needs (database, env). Point each consumer at them the way its blueprint's `surfaces` or env files say. Record what ran and where in `evidence/contract.txt`: repo, commit, command, URL.
3. **QA** proves every test case on its repo's surfaces. A case tagged with two repos passes only against the provider from step 2, never against a mock, a deployed environment or a recorded response.
4. **Cannot run a provider** (no database, no credentials, needs a cloud service): do not fake it. Mark the cases that need it `manual-pending`, write `Not proven end to end: <case ids> — <what was missing>` in `plan.md` → Verification, and list it in every PR under Verification.
5. **The final reviewer** gets every diff, the plan and each repo's blueprint path, and returns spec, quality and intent as usual, plus **contract**: does each side match `## Contract` exactly (names, types, nullability, error codes, auth), and does every consumer handle what the provider can now return? A contract ❌ is fixed in the same fix wave.
6. **One fix wave** for all repos, then the scoped re-check (`fix-loop.md`). A fix that changes the contract re-checks every repo that reads the changed part.

Stop every process you started before the final reply.

## Ship: one PR per repo

For each touched repo, in build order:

1. That repo's ship steps from `pr-body.md` (commands green, staged by path, plan folder copied in, pushed, PR opened or the open one updated).
2. After every PR exists, add the same block to each PR body, under `## Scope`:

```markdown
**Part of a change across repos**
- api: <PR url> — merge first
- app: <PR url> — merge after api is deployed
Contract: `.plans/<slug>/plan.md` → Contract
```

The merge order comes from the build order and from `Compatibility` in `## Contract`. When a consumer cannot run against the old provider, say so in its PR in one line: `Do not merge before <provider PR> is deployed.`

The final reply lists every PR, the merge order and anything not proven end to end.

## Handoff: work for a repo this run cannot change

A `read-only` repo, a repo that is not cloned, or another team's service still needs its part done. Write `<plan folder>/handoff-<repo>.md`, complete enough to start a run from with no other context:

```markdown
# Handoff: <what this repo must change>

From: <task or issue link> · Needed by: <consumer repo and PR, when it exists>

## Goal
<one or two sentences, from this repo's side>

## Contract
<the block from plan.md, word for word>

## Acceptance criteria
1. <observable from outside this repo>

## Test cases
| ID | Case | Expected |

## What the consumer assumes
<defaults, error handling, timing>

## Start it
`/cox:mode <path to this file>` in that repo.
```

Consumer tasks that need the handed-off work are built against `## Contract`; their cross-repo test cases are `manual-pending` and the PR says what they wait for. Name the handoff file in the final reply.

## Run from inside one repo

`kind: member`: the session started in one repo of a workspace. It is a normal single-repo run in this repo, with two additions:

- The scout may **read** the sibling repos `workspace.mjs` lists, to check the real contract instead of guessing (their folders are outside this project, so Claude Code may ask for access).
- Work the task needs in a sibling is never done from here. Write a handoff file for it in this repo's plan folder and say in the final reply: `Needs changes in <repo>: .plans/<slug>/handoff-<repo>.md. To build both together, start /cox:mode from <workspace path>.`

## Other skills

- `/cox:lite` works in one repo. Started in a workspace folder it asks which repo, or says the work crosses repos and hands it to `/cox:mode`.
- `/cox:tasks` lists the board of every repo that has a `.cox/links.json`, with the repo name on each item.
- `/cox:setup` in a workspace folder creates and updates `.cox/workspace.json`, and offers to set up each repo that has no blueprint.
