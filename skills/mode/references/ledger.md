# Ledger

The ledger is the `## Ledger` section of `.plans/<slug>/decisions.md`. It replaces questions with decisions the person can see and undo.

## Lines

```
Ruling: <what you decided> — <why> — <cost if wrong>
Plan edit: <what the person changed in plan.md> — <what the factory did about it>
Parked: <finding id> — <why it stays open> — <who should look>
Task <n>: complete (commits <base7>..<head7>, review clean)
Task <n>: complete (commits <base7>..<head7>, <k> parked)
Task <n>: complete (commits <base7>..<head7>, final review)
Switch: <old playbook> → <new playbook> — <why>
```

## When to write a ruling

- The spec or plan is silent or contradicts itself, and the choice can be undone.
- A reviewer finding you judge to be a false positive. Say why; never drop it silently.
- A cap you would have asked to exceed.
- A blueprint rule that does not fit this case (that is also a **Deviation** in the build log).

## When not to

- Product or preference choices no test can settle, and the four stops in `SKILL.md`. Those go to the person.
- Anything the person wrote in `plan.md`. Their edits are instructions, not choices to rule on.

## Good and bad

Good: `Ruling: rows with a blank SKU are reported, not imported — AC3 is silent; blocking the whole file is worse for a 5000-row import — cost if wrong: one small follow-up to block instead`

Good: `Plan edit: AC2 now 10,000 rows (was 5,000) — reopened task 1 and TC9; parser streams instead of loading the file`

Bad: `Ruling: handled edge cases` (no what, no why, no cost)
