# Investigate

A read-only question: how does X work, why is it built this way, is there a problem with Y. No edits to the repo.

1. **Trace** the subsystem with `cox-scout`, citing `file:line`.
2. **History** for "why" questions: the commits and PR discussions that introduced and changed it. Quote what the authors wrote; mark your own inferences as inferences; say what the record does not answer.
3. **Settle empirical questions by running something:** a probe script, a test in a scratch location, a query. Prefer evidence to argument.
4. **Answer:** the direct answer first, then the trace, then the evidence. If you found a real problem, offer the playbook that would fix it.
