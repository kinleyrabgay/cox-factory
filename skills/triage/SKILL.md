---
name: triage
description: Turn bug reports, error-tracker events or user feedback into work - dedupe against open tickets, verify each claim against the code, reproduce where cheap, and classify as easy fix, needs a human, or not a bug, with evidence and acceptance criteria. Never pushes code. Use for "triage these issues", a Sentry or GitHub issue link, or a pasted error.
argument-hint: '[issue links, Sentry ids, or a pasted error or feedback]'
---

# Triage

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

Sort incoming reports into work. You file and recommend; you do not fix here (that is the `debug` skill).

1. **Collect** the batch: issue links, error events, pasted reports. On a schedule, respect its limits (how many per run).
2. **Dedupe** each against open tickets (`gh issue list --search`, the tracker named in the blueprint's `tracker`). A duplicate gets a comment on the existing ticket ("seen again", count, release), never a new ticket.
3. **Verify the claim** against the code: find the path (`file:line`), check the release it was seen in, and reproduce when it is cheap and safe (a failing test is best). Record the evidence.
4. **Classify:**
   - **Easy fix:** cause clear, fix small and safe. File it ready, with the evidence and the suggested fix path.
   - **Needs a human:** a product decision, a risky area, or unclear. File it with the open question and your recommended answer.
   - **Not a bug:** expected behavior or noise. Say why; close or leave it per the tracker's rules.
5. **Every ticket you file:** summary, steps to reproduce, expected, actual, evidence, suggested fix path, acceptance criteria. Check `PRODUCT.md` so the priority reflects who is affected.
6. **Report** in a few lines: filed, duplicates, waiting on a person, not bugs.
