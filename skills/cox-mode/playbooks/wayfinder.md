# Wayfinder

For a big or foggy idea: too unclear to plan, or 6+ tasks. The output is tickets, not code.

1. **Readback** the idea first (`readback` skill), so the grilling starts from a shared understanding.
2. **⛔ Grill.** Interview the person relentlessly, one question at a time, each with your recommended answer, until the idea is sharp. Cover: who it is for, what success looks like, what is out, the risky unknowns, data and migration, rollout. Settle anything a prototype can settle by prototyping. Record each decision in `.plans/<slug>/decisions.md`. This may span sessions; the decisions file is the memory.
3. **Spec.** Write it from the decisions, without re-interviewing:
   - Problem (user's view) · Solution (user's view)
   - User stories, numbered, as many as it takes: `As a <actor>, I want <feature>, so that <benefit>`
   - Implementation decisions: modules, interfaces, schema, contracts. No file paths; they go stale.
   - Testing decisions: seams, prior art in the repo
   - Out of scope · Further notes
   Publish it to the tracker if one is connected (blueprint `tracker`), else save it as `.plans/<slug>/spec.md`. Save the ticket list as `.plans/<slug>/tickets.md`; each ticket later gets its own `.plans/<issue>-<slug>/` folder.
4. **Cut into tickets.** Each ticket: one vertical slice a single goal can finish (1–5 tasks), with ACs and `Depends on: #…`. Check the dependency graph has no cycles. Group into waves of tickets whose dependencies are all closed.
5. **⛔ Lint and ready.** Flag vague ACs and fix them. The person moves the good tickets to Ready.
6. **Build.** Small set (≤5 tickets): run `feature.md` per ticket, in wave order. Larger set: hand to a board runner (Cox board, or one goal per ticket in parallel worktrees), wave by wave. Each ticket gets its own PR.
7. Interrogate any ticket in auth, money or data-loss territory.

**Reply:** the `.plans/<slug>/` folder, spec link, ticket list with waves, what is Ready.
