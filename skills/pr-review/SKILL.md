---
name: pr-review
description: Review one or more pull requests the way this project's own reviewers would - against its blueprint (rules by id, layers, protected paths, mirror files), its PRODUCT.md, the PR's description and linked issue, and what depends on the changed code - with three verdicts (spec, quality, intent), inline comments on exact diff lines, run-proven findings only, and nothing posted until the person says so. Use for /pr-review <PR link(s)>, "review this PR", "review #42", or a GitHub PR URL.
---

# PR review

A review that knows the project. Generic reviewers comment on style; this one checks the change against the rules the team wrote down, the problem the PR claims to solve, and the code that depends on it.

**Never post, approve, merge or push on your own.** You draft; the person reads, edits and says "post".

## Input

One or more PRs: full links (`https://github.com/o/r/pull/42`), `o/r#42`, or `#42` for this repo. Review each one separately, one report per PR. Several PRs: do them in turn and finish with a one-line verdict per PR.

## 1. Gather (per PR)

```bash
gh pr view <n> -R <owner/repo> --json number,title,author,url,body,baseRefName,headRefName,isCrossRepository,additions,deletions,changedFiles,files,closingIssuesReferences,reviews,statusCheckRollup
gh pr diff <n> -R <owner/repo> > /tmp/pr-<n>.diff
```

- **The brief:** the PR description plus every linked issue (`gh issue view`). That is what "done" means for this PR. No description and no issue: say so as a finding (Important) and review against the title.
- **The project's rules:** `.cox/blueprint/blueprint.yaml` (rules with ids, `protected`, `generated`, `mirror`, `commands`), `ARCHITECTURE.md`, the `areas/` note for each touched area, and `PRODUCT.md`. No blueprint: use `CLAUDE.md`, `CONTRIBUTING.md` and the patterns of the surrounding code, and say which.
- **Context:** for each changed exported function, type, route or component, find its callers and dependents (`grep -rn`, or the `context_*` tools in Cox). A change that is fine alone can break a caller.
- **History:** earlier reviews on this PR (`reviews` above): do not repeat a point already raised and answered.
- **Checkout** (read the real files, not just the diff): `git worktree add --detach /tmp/pr-<n> && cd /tmp/pr-<n> && gh pr checkout <n> -R <owner/repo> --detach`. Remove the worktree at the end.
- **Fork PRs** (`isCrossRepository`): do NOT run their scripts, installs, builds or tests. Read only.

## 2. Check

Work through the `review` skill's verdicts, with the PR as the task:

1. **Spec:** does the diff do what the brief says, all of it and nothing extra? Unrelated changes in the same PR are a finding.
2. **Quality:** each blueprint rule that applies, cited by id (`RX-1`). Layers and boundaries per ARCHITECTURE.md. New code shaped like the `mirror` file for its kind. Edits to `protected` paths justified in the description; `generated` files changed only by their generator. Tests at public seams, edge cases, no tautologies.
3. **Intent:** read the brief and PRODUCT.md, then ask whether the change solves the problem for the user it names, not just the literal request.
4. **Security lens** on input handling, auth, data access, new dependencies: only issues with a concrete exploit path (see `security-pass`).
5. **Prove what you can:** for a same-repo PR, run the blueprint `commands` (lint, types, test) for the touched area and quote the result lines. A claim you could not prove is marked "unverified", never stated as fact.

## 3. Draft

```
PR:       <owner/repo>#<n> "<title>" by @<author> · +<a> −<d> · <files> files
Brief:    <one line: what the PR says it solves, and where that comes from>
Spec:     ✅ | ❌  <one line>
Quality:  ✅ | ❌  <one line, with rule ids>
Intent:   ✅ | ❌  <one line>
Checks:   <command → result> (one per line) | not run: <why>
Verdict:  APPROVE | COMMENT | REQUEST_CHANGES

Inline comments (only on lines inside the diff):
  <path>:<line> [blocker|major|minor|nit] <rule id or AC> — what is wrong. Fix: <what>.

General notes:
  - <points that are not about one line>
```

- **Severity:** blocker (wrong behavior, data loss, security, broken build, intent miss), major (rule violation, missing test for a behavior, likely bug), minor, nit. At most 25 inline comments; drop nits first.
- **Line numbers:** new-file line for added or unchanged lines, old-file line for removed ones. A point about a line outside the diff goes under General notes.
- **Tone:** say what is wrong and how to fix it, once. Credit what is good in one line in the summary, not per comment.

## 4. Post (only after "post", "yes" or the person's edits)

Show the draft, ask "Post it as <verdict>?", and wait. When they agree:

```bash
gh api repos/<owner>/<repo>/pulls/<n>/reviews --method POST --input review.json
```

`review.json` = `{"event": "<VERDICT>", "body": "<summary + general notes>", "comments": [{"path": "...", "line": 42, "side": "RIGHT", "body": "..."}]}`. Then remove the worktree. In Cox, `cox pr-review <link>` drafts the same review and `cox review post <id>` posts it after you read it.
