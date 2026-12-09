---
name: user-stories
description: Write or fix user stories and acceptance criteria - "As a / I want / so that" with Given/When/Then criteria a user can check, sized small, split well, unhappy paths covered, checked against INVEST. No code. Use for /user-stories, "write stories for", "acceptance criteria for", "split this story", "is this story ready", or when a backlog item is vague.
argument-hint: '[a feature, a requirement or an existing story]'
---

# User stories

Turn a need into stories a developer can build and a tester (or client) can check, without reading code.

**No code.** Write markdown only (`.cox/ba/requirements/R-<n>-<slug>.md`, or where the person asks).

Read `.cox/ba/` first when it exists: `ba.yaml` (story rules `STORY-n`, the story template, the definition of ready), `PRODUCT.md` (users and decisions), `GLOSSARY.md` (the words to use) and `areas/<area>.md` for the part of the product the request touches. No `.cox/ba/`: suggest `/cox-ba:setup` in one line and carry on with INVEST.

## Shape

```
### US-<n> <short title, verb first>
As a <specific user>, I want <capability>, so that <benefit>.
**Acceptance criteria**
- Given <context>, when <action>, then <observable result>
- ...
**Notes** (optional): business rules (BR-n), designs, examples
```

## Rules

- **A specific user.** "As a branch manager", not "as a user". If several roles differ, they are different stories or different criteria.
- **The benefit is real.** "so that the report goes out on Monday" beats "so that it works".
- **Criteria are Given/When/Then and observable.** A user or tester sees the result on screen, in a file, an email, a number. No "should be easy", no internal state.
- **Concrete examples beat abstractions.** "Given a 120-character name" beats "Given a long name".
- **Cover the edges that matter:** empty, invalid input, no permission, duplicate, limits, time (late, expired, time zones), money (rounding, currency). One criterion each where they apply.
- **3–7 criteria per story.** More means the story should be split.

## Splitting

Split a story that is too big (more than a day or two of work, or more than 7 criteria) along one of these lines, in this order of preference:

1. **Workflow step:** create / view / edit / delete.
2. **Business rule:** the simple rule first, the exceptions later.
3. **Happy / unhappy path:** the main path, then the errors.
4. **User role:** the main user first.
5. **Data variation:** one type, then the others.

Never split by technical layer (UI story, API story): each story must deliver something a user can see.

## Check (INVEST)

Before calling a story ready, check each letter and fix what fails:

- **I**ndependent: can be built and shipped alone (or `After: US-n` says why not).
- **N**egotiable: says what, not how.
- **V**aluable: the "so that" matters to someone real.
- **E**stimable: a developer could size it; no unknowns hidden inside (those go to Open questions).
- **S**mall: fits the size above.
- **T**estable: every criterion is Given/When/Then and observable.

## Fixing an existing story

Show the story, then a short list: what fails INVEST and why, then the rewritten story (or the split). Keep the author's words where they were right.
