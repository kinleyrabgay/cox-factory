---
name: gap-analysis
description: Compare what exists today with what is needed - a feature, a spec, a competitor, an old system, a client document - and list each gap with its impact, a priority (must / should / could / won't) and the user story that closes it. No code. Use for /gap-analysis, "what's missing compared to", "does the product cover this spec", "make X work like Y", migration and replacement projects, or a client requirements document checked against the product.
argument-hint: '[what to compare: a spec, a document, a reference product]'
---

# Gap analysis

**First, read `.cox/ba/`** when it exists: `PRODUCT.md` (personas, what we said no to), `GLOSSARY.md` (use these words) and the area note in `areas/` for the part of the product this touches. Stories that come out of it follow `ba.yaml`. No `.cox/ba/`: suggest `/cox-ba:setup` in one line and carry on.

Find out what is missing between **where we are** and **where we need to be**, and turn each gap into something the team can decide on.

**No code.** Read the product (code, screens, docs) to establish the current state; write markdown only.

## 1. Pin down both sides

- **Target:** the spec, document, reference product or the person's description. Break it into numbered capabilities (T-1, T-2…), in the target's own words.
- **Current:** for each capability, what the product does today. Check it in the code or the running app; cite the screen or file. "Not found" is a finding too; say where you looked.

## 2. The gap table

| Target | Today | Gap | Impact | Priority | Closes with |
|---|---|---|---|---|---|
| T-1 Export to Excel | CSV only (Reports screen) | No .xlsx | Finance re-formats by hand every month | must | US-3 |

- **Gap** types: missing, partial, different behaviour, worse (slower, more steps), not needed.
- **Impact** in business terms: who, how often, what it costs.
- **Priority** MoSCoW: must / should / could / won't (this time). Say why for every "must".
- **Closes with:** the user story (write it with the `user-stories` skill) or "decision needed".

## 3. Summary

- Coverage: how many target capabilities are met, partial, missing.
- The musts, in the order you would build them, and why.
- Things in the target you recommend **not** building, with the reason.
- Open questions for the client.
