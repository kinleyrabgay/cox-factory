# Examples

What to type for each kind of work, what the factory does, and when it needs you. `/cox:mode` picks the playbook from your words; you never have to name it. With the plugin, type `/cox:mode` instead.

⛔ marks the points where it waits for you.

- [A rough idea](#a-rough-idea)
- [Bug fixes](#bug-fixes)
- [Features](#features) · [Small feature, short cycle](#small-feature-short-cycle) · [A change across repos](#a-change-across-repos)
- [Refactor](#refactor) · [Performance](#performance) · [Quick change](#quick-change)
- [Triage](#triage) · [PRs to merge-ready](#prs-to-merge-ready) · [Long unattended run](#long-unattended-run) · [Questions](#questions-about-the-code)
- [Tips for good prompts](#tips-for-good-prompts)

---

## A rough idea

Not sure how to phrase it? Dump it. Skill: `readback`.

```
/readback ok so the sales guys keep exporting the orders table to excel every monday and then
fixing the dates by hand, its annoying, also maybe they want it emailed?? not sure. dont touch the
old export button tho finance uses it
```

```
What I heard
Sales wants a weekly orders export they can use as-is, without fixing dates by hand.

Why
Every Monday someone exports orders and corrects date formats in Excel before using it. (guess: the export writes ISO dates and their Excel expects DD.MM.YYYY)

Done looks like
- A download of last week's orders with dates in the format sales uses
- It opens in Excel with no manual fixes

Constraints
- The existing export button stays exactly as it is (finance uses it)

Not included
- Emailing the file (you weren't sure; easy to add next)

I'm assuming
- "Last week" means Monday to Sunday, in the company's time zone
- Same columns as the current export

Questions
1. Date format? [recommended: DD.MM.YYYY, matching your locale settings]

Next
/cox:mode feature, about 2 tasks

Is that right? Correct anything, or say "yes".
```

Reply `yes`, or correct it (`also email it to sales@ every monday 8am`). On yes it saves `.plans/weekly-orders-export/brief.md` and starts the feature.

`/cox:mode` does the same by itself when you give it a raw dump instead of an issue or an error, so you can also just type `/cox:mode ok so the sales guys keep…`.

---

## Bug fixes

Playbook: `bug-fix`. Nothing ships without a repro that fails before the fix and passes after it.

### Crash from an error report

```
/cox:mode fix sentry SHOP-4411
/cox:mode fix this: TypeError: Cannot read properties of undefined (reading 'otc') at OrderBl.build (order-bl.ts:88)
```

Turns the error into a failing test → rules out causes one by one → marks the root cause `Confirmed` → checks sibling code paths for the same mistake → fixes → proves the same repro passes.

```
repro   ✖ order-bl.spec › keeps otc=0 when catalog row is missing   (same TypeError)
cause   Confirmed · order-bl.ts:88  `if (!row.otc)` treats 0 as missing
sibling order-create.bl.ts:41 has the same check → included
proof   ✔ repro passes · ✔ lint · ✔ 412/412 tests · ✔ build
```

Usually no questions at all until the PR.

### Small bug: the fast lane

```
/cox:mode bug-fix the "out of stock" badge shows on every product in the cart, not just the empty one
```

A clear symptom in one area runs as `bug-fix · fast lane`. The Lead reproduces it, confirms the cause, writes the failing test, fixes, runs your checks and gets one independent review, with no other agents and no plan stop. The PR carries a short `plan.md` and `evidence/` (red test output, checks, risk, diff). If `risk.mjs` finds money, auth or data-loss code, or the cause stays `Likely`, it leaves the fast lane and runs the full pipeline.

### Bug that is hard to reproduce

```
/cox:mode bug: invoice list jumps to the top every ~750ms when idle. repro first.
```

Drives the real app, adds logging, tightens conditions (more data, polling on) until it fires, then narrows the cause. If it never reproduces, it stops and tells you what it tried. It does not ship a guess.

### Regression since a release

```
/cox:mode #812 discount resets after save since v3.4
```

Reads the history (`git log -S`, the PRs involved), runs `git bisect` between the good and bad release, explains the bad commit.

⛔ Only if a product choice comes up that no test can settle, for example "keep the discount on duplicate too? [yes]".

---

## Features

### From an issue (1–5 tasks)

```
/cox:mode #840
/cox:mode add bulk price import from CSV to the pricing page, max 5000 rows
```

⛔ Approve: read `.plans/840-…/plan.md`. It ends with up to 5 questions, each planned on a recommended answer. Answer some, edit the file if you like, or reply `go` to keep the defaults.

Then builds in slices (test first; tasks that share no files at the same time), reviews the risky tasks early, then all at once proves it on the blueprint's surfaces, reviews the whole branch and runs a security pass when the files call for one, fixes what those found, and opens the PR.

### Small feature, short cycle

```
/cox:mode add a confirm modal before deleting a saved filter   # small and clear: takes the short cycle by itself
/cox:lite add a confirm modal before deleting a saved filter
/cox:lite --go add an "Export" button to the orders toolbar that calls the existing export
/cox:mode lite #912
```

⛔ One short plan: goal, up to 5 ACs, the files it will touch, test cases and up to 3 questions with recommended answers. Reply `yes`, or edit `plan.md`. With `--go` there is no stop: the defaults become rulings.

Then the Lead builds it itself (test first), runs every blueprint check in one call, runs `risk.mjs` (security and adversary passes still run when it asks), takes one round of screenshots if it's UI, gets one independent review and opens the PR. `--rounds 2` allows a second review round on the fix.

### A run that was cut off

```
/cox:mode continue
```

After a rate limit, a crash or a closed terminal, on the same branch. The first line says where it stopped (`cox:mode · resume · .plans/840-bulk-price-import/ · at build, wave 2`). Finished tasks stay as they are, files a builder left half-changed go to a fresh builder that reads them first, and the run goes on to the PR.

### A change across repos

The API and the app are separate repos. Open Claude Code in the folder that holds both (set up once with `/cox:setup` there), with each repo on the branch you want:

```
/cox:mode #612 admin can upload a brand logo when creating a brand
/cox:mode fix: brand creation fails with "Invalid input" when the logo is missing (app issue #608)
```

```
cox:mode · feature · 2 repos (api → app) of 3 · 5 tasks · plan .plans/612-brand-logo/plan.md
```

⛔ Approve one plan. Its `## Contract` section says exactly what crosses between the repos:

```
- api → app · GraphQL mutation createBrand(input: CreateBrandInput!)
  - new field CreateBrandInput.logoUrl: String (optional, max 2048, https only)
  - new error BRAND_LOGO_INVALID when the URL fails validation
- Compatibility: the old app works against the new api (the field is optional)
```

Then the contract lands in the API first and is reviewed, the rest of the API and the app build at the same time, the app is proven against the API running from your working tree, and you get two linked PRs with the order to merge them in.

Started inside the app repo instead, the same request builds the app side only and writes `.plans/<slug>/handoff-api.md` for the API. A repo marked `read-only` in the workspace always gets a handoff file. More: [Workspaces](workspaces.md).

### Fixes after a feature

You built a feature with `/cox:mode` and its PR is open. Stay on that branch:

```
/cox:lite the empty state shows before the data loads
/cox:lite cancel should also clear the search box
```

Lite sees the open PR and says `cox:lite · follow-up on #930`. It reads that run's `plan.md`, appends a `## Follow-up 1` section with the new ACs and test cases, builds, reviews only the new diff (with the original plan as context) and pushes to the same PR with a `## Follow-up` note in its description. Earlier ACs must still pass.

If the work turns out bigger than lite (a second area, a new data model, money or auth code), it says so and asks to switch to `/cox:mode`.

### A big or unclear idea

```
/cox:mode enterprise SSO: SAML and Google login for org accounts
```

Too big for one run, so it switches to `wayfinder`:

⛔ An interview, one question at a time, until the idea is sharp (decisions saved to a file, so it can span sessions).
→ A spec (user stories, decisions, testing, out of scope).
→ Tickets, each small enough for one run, with dependencies, grouped into waves.
⛔ You move the good tickets to Ready.
→ Each ticket then runs as its own feature, with its own PR.

### A screen from a design

```
/cox:mode build the customer detail page from figma node 12:345
```

Finds the components and tokens to reuse, plans every state (loading, empty, error, long text), builds, then audits it against the frame with the `ui-audit` method and fixes what it finds (up to 3 rounds) at every width or device in the blueprint, in every theme. The PR includes the screenshots.

⛔ Approve the plan.

### Check a built screen against Figma

```
/cox:ui-audit https://www.figma.com/design/AbC123/Orders?node-id=12-345 /orders
/cox:ui-audit <figma link> /orders empty,loading,error
```

Reads the frame (picture, sizes, spacing, type, colours, tokens) through Figma's MCP server, opens `/orders` in the browser at the frame's width and every width in your blueprint, in each state, and compares: side by side, computed styles against Figma's values, your design-system rules (shared components, tokens), accessibility. You get a table of mismatches with severity, screenshots and the `file:line` to fix, and nothing is changed. Then `/cox:lite fix the UI audit findings in <evidence folder>`.

Needs Figma's MCP server once: `claude mcp add --transport http figma https://mcp.figma.com/mcp`.

---

## Refactor

```
/cox:mode move invoice state from the BehaviorSubject service to a signal store
/cox:mode split the 900-line checkout.service.ts by responsibility, no behavior change
```

⛔ Agree which public interfaces must not change.
→ Locks their behavior with tests first → deletes dead code → migrates callers in waves (tests green after each) → deletes the old API in the same PR.

If the refactor would change behavior, it stops and treats it as a feature.

## Performance

```
/cox:mode invoice list takes ~4s to load, get it under 1s
/cox:mode reduce the main bundle below 300 kB
```

Measures a baseline (median of 3 runs), profiles, tries one change at a time with before/after numbers, keeps only real wins.

```
baseline 4.12s
H1 batch customer lookups   4.12 → 1.40s  keep
H2 memoize date pipe        1.40 → 1.38s  revert (noise)
H3 page size 2000 → 100     1.40 → 0.61s  keep
```

## Quick change

```
/cox:mode rename "Client" to "Customer" in the header
```

No plan, no questions: change → checks → one review → PR. If it turns out to touch more than one area, it says so and switches to the feature playbook.

## Triage

```
/cox:mode triage new Sentry issues from the last 24h
/cox:mode triage open issues labelled "bug-report"
```

For each report: checks it is not a duplicate, verifies the claim against the code, and sorts it into easy call (ticket with evidence, optionally a fix run), needs a human (ticket with the open question and a recommended answer) or not a bug. Ends with a short brief.

## PRs to merge-ready

```
/cox:mode get PRs #918 #921 merge-ready
```

Resolves conflicts, answers review comments on their merits, finds the cause of CI failures (a flaky test is treated as a bug), re-verifies after every push. Stops at merge-ready; you merge.

## Long unattended run

```
/cox:mode I'm going offline. Make all tests in packages/api pass on Node 22. Don't stop until they do.
```

Writes the exit condition first ("`npm test` in packages/api passes on Node 22"), then iterates: smallest change → check → keep or discard. Logs every iteration in `.plans/<slug>/decisions.md`. Stops when the condition holds or at a real dead end, never by weakening the condition.

## Questions about the code

```
/cox:mode how does token refresh work, and is there a race on parallel 401s?
/cox:mode why do we store prices as strings?
```

Read-only. Traces the code with `file:line`, reads the commits and PRs behind it for "why" questions, and runs a probe when the question can be settled by running something. Offers a fix run if it finds a real problem.

---

## Tips for good prompts

- **Point at the source of truth:** an issue number, an error id, a PR URL, a design link. The factory reads them itself.
- **Say what done looks like** when it is not obvious: "under 1s", "same behavior", "works offline".
- **Name constraints:** "no new dependencies", "don't touch the public API", "backend PR #77 is not deployed yet".
- **Add "repro first"** for bugs you suspect are subtle.
- **Reply `go`** to keep the plan's recommended answers when they look right.
- **Keep the blueprint current.** Most bad output traces back to a rule nobody wrote down. Run `/blueprint learn` after a few runs to turn repeated review findings into rules.
