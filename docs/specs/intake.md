# Intake: Linear, Jira, PR review from a link

Milestone 0.2 of the [platform plan](../platform-plan.md). Work arrives from the trackers you already use,
and every write outside Cox is either clicked by a human or allowed by a rule they turned on.

## Linear and Jira (A2)

- **Pages:** Sources → Linear / Jira (shown once a team/project is configured). Issues grouped by state,
  search, State / Assignee / Show filters, multi-select hand-off, Inspector with description, comments,
  *Move to* (a click = one audited write) and the hand-off form (Now / Later).
- **Hand-off:** the lead starts a goal with `sources: [{ type: 'issue', tracker, key, … }]`; the issue
  text and comments are wrapped as untrusted data. The PR body gets `Fixes ENG-123` (Linear closes it;
  Jira links it).
- **Status sync (opt-in, off by default):** move to a state when the goal starts building, move when the
  PR opens, comment the PR link. Every write is in the audit log as a sync rule; failures land in the
  Inbox.
- **Triggers:** *When a Linear/Jira issue moves to <state>* (polled every 5 minutes, first look only
  records the snapshot), with the same actions and limits as GitHub/Sentry triggers.
- **Auth:** Linear personal API key; Jira Cloud email + API token (REST v3, `search/jql`). Credentials in
  `runs/secrets.json`; team/project, site, JQL filter and sync rules in
  `.cox/integrations/{linear,jira}.json`.

## PR review from a link (A3)

Sources → **PR reviews** (or ⌘K *Review a pull request…*):

1. Paste a PR link (`https://github.com/o/r/pull/n`, `o/r#n` or `#n`). Only PRs of this project's repo.
2. Cox checks it out in its own folder (`~/.cox/worktrees/<repo>-<hash>/pr-<n>`, via
   `git worktree add --detach` + `gh pr checkout --detach`) and saves `gh pr diff`.
3. The Reviewer bot (role `reviewer`, or pick another) reads the description and diff (both wrapped as
   untrusted), can use the `context_*` tools, and answers with JSON: summary, suggested event, inline
   comments. Comments on lines outside the diff become *Other notes*.
4. You edit everything in the diff viewer: summary, notes, add/edit/delete comments on any diff line.
5. **Post review** (Comment / Request changes / Approve) asks for confirmation, then
   `gh api POST repos/o/r/pulls/n/reviews` with the head commit. Audited as a GitHub write by you.

**Fork PRs:** while the bot reviews a PR from a fork, every shell command it tries needs your approval
(sticky, never "Always allow"), and it's told not to run the PR's scripts. *Allow scripts and re-run* is
an explicit, audited decision; commands still ask.

Files: `runs/reviews.json`, `runs/reviews/<id>.diff`. *Remove the checkout folder* cleans up.

## API

| Area | Routes |
|---|---|
| Trackers | `GET /trackers` · `GET /trackers/:id` · `PUT/DELETE /trackers/:id/credentials` · `GET /trackers/:id/scopes` · `PUT /trackers/:id/config` · `GET /trackers/:id/issues` · `GET /trackers/:id/issues/:issue` · `POST /trackers/:id/handoff` · `POST /trackers/:id/issues/:issue/move` |
| Reviews | `GET/POST /reviews` · `GET/PATCH/DELETE /reviews/:id` · `POST /reviews/:id/rerun` · `POST /reviews/:id/post` · `POST /reviews/:id/cleanup` |

## Removed

Microsoft Teams intake was removed: Cox is a local, single-developer tool, and taking requests from
other people through one person's Claude login is not something it supports.

## Not done / later

- PRs from other repos than the project's.
