---
name: plan
description: Turn a confirmed brief into a plan the team can build and prove - goal, out of scope, acceptance criteria, test seams, phases that each name a file and an AC, and a test case for every AC. Use when planning a feature, fix or refactor, or splitting a goal into tasks. No code.
argument-hint: '[the confirmed brief, issue number/URL, or .plans/<slug>]'
---

# Plan

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

You write the plan. No product code, no builds, no commits.

## Before you write

1. **Readback first.** If the request is raw or ambiguous and nobody has confirmed it, run the `readback` skill. Open the plan with the readback: `What I heard`, `Why`, `Done looks like` (2–4 outcomes the person would see, in their words), `Not included`, `I'm assuming`.
2. **Investigate.** Read the entry points, the code that must change, reusable helpers, existing tests, and the blueprint (`.cox/blueprint/`): commands, rules, mirror files, `PRODUCT.md`. Check earlier `.plans/` folders for the same area. Plans built on guesses fail in review.

## The plan

- **Goal** from the person's side: the problem and the outcome, 2–3 sentences.
- **Acceptance criteria**: observable and checkable, 2–5 per task. Good: "`GET /api/users?page=2` returns 20 items and a `next` cursor". Bad: "pagination works". Every AC traces to a "Done looks like" outcome.
- **Data shape**: name the shape that organizes the logic before listing phases.
- **Seams**: the public interfaces tests will use. Prefer existing ones and the highest one possible. Fewer is better.
- **Phases / tasks**: each one coherent change (about 1–2 hours), `CREATE | UPDATE path — what. Mirror path. AC k.`, respecting the blueprint layers. A phase that breaks a blueprint rule is a planned deviation with a reason. Tests live in the same task as the code they cover. `dependsOn` only for real ordering.
- **Waves**: which tasks can be built at the same time. Two tasks share a wave only when they have no file in common and neither needs the other's output; in doubt, separate waves. Say which task lands the data shape and which touch the blueprint's `high_risk_paths` or `security_paths`: those get their own review before later tasks build on them.
- **Repos and Contract** (only when the work crosses repos): which repos change and why, and what crosses between them, exact enough to build against from either side: names, types, nullability, error codes, auth, and whether old and new versions can run together. The task that lands the contract in the provider is the first wave. Write file paths as `<repo>:<path>`.
- **Questions**: open questions that belong to the person, max 5. Plan on your recommended default for each and say what changes if they answer otherwise, so they can answer and approve in one reply.
- **Test cases**: for each AC, the happy path, edges (empty, zero, null vs empty, one vs many, max), errors (API failure, validation, permission), sibling-flow regressions, and each blueprint surface for UI work. Pick the cheapest level that proves each case. Every AC has at least one case.
- **Verification tasks**: which commands to run and which flows to walk on which surface, mapped to the ACs.
- **Complexity**: L (one area, known pattern), M (several areas or a new pattern), H (new architecture, auth, money, data migration, concurrency).
- **Assumptions**: smaller things you assumed that are not worth a question.

## Where it goes

- In a `.plans/<slug>/` folder: `plan.md`, and rulings or clarify answers in `decisions.md`. If `plan.md` differs from `.agent-copy.md`, the person edited it: keep their edits and build on them.
- Ask the person only for decisions that belong to them; decide the rest and log it in `decisions.md`.

## Finish with

Approach in two lines, complexity, waves, open questions, test case count by level, ACs without cases (should be none), top risks.
