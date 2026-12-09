---
name: process-map
description: Map a business process as-is and to-be - actors, steps, decisions, hand-offs and pain points - as a mermaid flowchart (or swimlane) plus a short step table, so the team agrees on how work flows today and after the change. No code. Use for /process-map, "map the flow", "how does this work today", "as-is / to-be", "draw the process", or before a change that touches several people or screens.
argument-hint: '[the process or flow to map]'
---

# Process map

**First, read `.cox/ba/`** when it exists: `PRODUCT.md` (personas, what we said no to), `GLOSSARY.md` (use these words) and the area note in `areas/` for the part of the product this touches. Stories that come out of it follow `ba.yaml`. No `.cox/ba/`: suggest `/cox-ba:setup` in one line and carry on.

Make the flow visible so the person, the client and the team agree on it before anything is built.

**No code.** Read the code and docs to learn the real flow; write markdown only.

## 1. Find the real flow

- From the person: who does what, in what order, with what tools.
- From the product: the screens, states, emails and jobs involved. Check the code for the states something can be in (status enums, guards, scheduled jobs): they are often the true process.
- Mark anything you inferred rather than were told with `(inferred)`.

## 2. Draw it

One mermaid flowchart per map. Use swimlanes (`subgraph`) when more than one actor is involved.

```mermaid
flowchart LR
  subgraph Customer
    A[Submits request] --> B{Complete?}
  end
  subgraph Back office
    B -- yes --> C[Reviews]
    B -- no --> D[Asks for missing documents]:::pain
    D --> A
  end
  classDef pain fill:#fde2e2,stroke:#e11d48
```

- Boxes are actions, verb first. Diamonds are decisions, as questions.
- Mark pain points (`:::pain`): waiting, re-work, manual copying, errors.
- Keep it under ~15 nodes; split a bigger process into stages.

## 3. Step table

Below the chart:

| # | Actor | Step | Input → output | Pain / rule |
|---|---|---|---|---|

## 4. As-is and to-be

When the request changes the process, draw both: **Current flow (as-is)** and **Future flow (to-be)**, then list what changes (steps removed, added, automated, moved to another actor). Each change usually becomes a user story.

## Done

Both maps (or one, if the process is new), the step table, the list of changes, and the questions the map raised.
