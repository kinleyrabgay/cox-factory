# Triage

Sort incoming reports (error tracker, issues, feedback) into work. Never pushes code itself.

1. **Collect** the batch. If running on a trigger, respect its throttle (sample rate, max per day).
2. **Dedupe** each against open tickets and earlier triage notes. A duplicate gets a comment on the existing ticket ("seen again", count, release), never a new ticket.
3. **Verify the claim** against the code: find the path, reproduce where cheap. Record evidence.
4. **Classify:**
   - **Easy call:** cause clear, fix small and safe. File a ticket labelled ready, with the evidence. If the run is allowed to chain, start one `bug-fix.md` run (chains are capped at 1; a fix run never starts another).
   - **Needs a human:** product choice, risky area, or unclear. File with the open question and a recommended answer.
   - **Not a bug:** expected behavior or noise. Note why; close or ignore per tracker rules.
5. Every filed ticket: summary, repro steps, expected, actual, evidence, suggested fix path, ACs.
6. **Report** a short brief: filed, chained, waiting on a person, duplicates.
