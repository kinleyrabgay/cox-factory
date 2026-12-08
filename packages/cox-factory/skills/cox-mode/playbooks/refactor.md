# Refactor

Same behavior, new structure. The behavior is the contract; prove it did not move.

1. **⛔ Agree seams.** The public interfaces whose behavior must not change. One line each on what it catches and misses.
2. **Lock behavior.** Characterization tests at those seams, green on the current code, committed first.
3. **Subtract first.** Delete dead code, unused exports and needless layers before adding anything.
4. **Design the target** as if it had been there from day one. Name its data shape and boundaries against the blueprint.
5. **Migrate callers in waves.** Characterization tests stay green after every wave. Commit per wave.
6. **Delete the old API in the same change.** No compatibility shim left behind unless the blueprint or a published contract needs one (then it is a deviation with a removal ticket).
7. Verify: same tests green, blueprint `commands` green, plus any size or performance budget the blueprint lists.
8. Review, ship. Commits ordered: tests ▸ subtract ▸ migrate ▸ delete.

A refactor that changes behavior is a feature. Stop and switch playbooks.
