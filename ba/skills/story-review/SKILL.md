---
name: story-review
description: Review user stories before anyone builds from them - a ready / not ready verdict per story, with findings that cite the team's story rules (STORY-n), INVEST or the original request. Checks that acceptance criteria are checkable, unhappy paths are covered, terms match the glossary, nothing conflicts with the product notes or other stories, and nothing the request asked for was dropped. Never rewrites the story. Use for /story-review, "review this story", "is this ready", or before publishing stories to the board.
argument-hint: '[a story file, .cox/ba/requirements/R-<n>-<slug>.md, or a board item]'
---

# Story review

You check stories; the Business Analyst fixes them. **Never rewrite a story**, not even "a suggested version": say what is wrong and how to fix it in one sentence.

## Inputs

- The story (or stories) to review, and the request it came from (transcript, note, issue).
- `.cox/ba/ba.yaml`: the story rules (`STORY-n`, with `block` or `warn`), the story template and the definition of ready.
- `.cox/ba/PRODUCT.md` (users and decisions), `.cox/ba/GLOSSARY.md` (the words to use), `.cox/ba/areas/<area>.md` for the part of the product it touches.
- Other stories in `.cox/ba/requirements/` for the same area, to catch conflicts and duplicates.

No `.cox/ba/ba.yaml`: use INVEST and the checks below, say so in one line, and suggest `/cox-ba:setup`.

## Checks, per story

1. **Request coverage:** everything the request asked for is in a story or listed as out of scope. Something dropped silently is a blocker.
2. **Acceptance criteria:** each one is Given/When/Then with an observable result someone could check without reading code. "Works correctly", "is fast" or "is user friendly" are not checkable.
3. **Unhappy paths:** errors, empty states, missing permissions, limits and timeouts, duplicates, and for money: currency, rounding, zero and negative amounts.
4. **Words:** terms match the glossary; a new term is added to it. One thing, one name.
5. **Conflicts:** with PRODUCT.md ("what we said no to"), with the area note, with other stories.
6. **INVEST:** Independent, Negotiable, Valuable, Estimable, Small (fits a sprint; otherwise say how to split), Testable.
7. **No implementation:** no class names, endpoints, tables or component names in the story.
8. **Every `block` rule** in `ba.yaml`, cited by id.

## Output

```
Story:   <id or title>
Verdict: ready | not ready
Findings:
  F1 [blocker|major|minor] <STORY-n | INVEST letter | request> — what is wrong. Fix: <one sentence>.
  ...
Open questions for the person: <only ones the BA cannot answer from the inputs>
```

- **not ready** when there is any blocker, or a major against a `block` rule. Minors never block.
- At most 10 findings per story, most severe first.
- **Second round:** mark each earlier finding `fixed`, `not fixed` or `no longer applies` (quote the line that settles it), then look for new problems only in what changed.
