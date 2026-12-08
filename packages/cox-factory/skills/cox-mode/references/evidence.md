# Evidence

**No completion claim without fresh evidence from this session.**

Before stating any status:

1. Name the command that proves the claim.
2. Run it in full, fresh. Not a cached or earlier run.
3. Read the whole output: exit code, failure count, warnings.
4. Claim only what the output shows, and quote the line that shows it.

| Claim | Needs | Not enough |
|---|---|---|
| Tests pass | test command output with 0 failures | an earlier run, "should pass" |
| Lint clean | lint output with 0 errors | a partial run on one file |
| Builds | build command exit 0 | lint passing |
| Bug fixed | the original repro now passes, on the same surface | code changed, unit tests green |
| Regression test works | seen failing before the fix, passing after | passing once |
| Agent finished | the diff shows the change | the agent said "done" |
| AC met | each AC checked line by line against evidence | the test suite is green |
| UI correct | screenshots at every blueprint surface width, both themes if the app has them | "looks fine" |
| Faster | before/after numbers, same method, median of 3+ | one run |

## Surfaces

Proof runs on the surface the blueprint names for that kind of change (`surfaces:` in `blueprint.yaml`): a browser at given widths, an emulator or golden tests, real HTTP calls, a CLI run. "Inconclusive" or the wrong surface is not a pass. Say so.

## Red flags

"should", "probably", "seems to", "looks good", satisfaction before verification, trusting an agent's report, verifying a part and extrapolating to the whole.

When a check fails, suspect the observation first (wrong env, stale build, wrong URL), then the code.
