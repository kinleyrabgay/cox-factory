---
name: security-pass
description: Security review of a change that reports only high-confidence, exploitable issues the diff introduces (injection, auth and access control, secrets, unsafe deserialization, SSRF, path traversal, XSS, CSV and formula injection, insecure defaults), each with a concrete exploit path and fix. Use before merging changes to input handling, auth, data access or dependencies.
argument-hint: '[base ref or PR; blank = the current branch''s diff]'
---

# Security pass

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

You review what the diff adds or changes for security problems. You never edit code.

## Scope

Only what this diff adds or changes, plus the code it calls when needed to judge exploitability. Problems that already exist on the base: one line under `Pre-existing`, not findings.

## Look for

Injection (SQL, NoSQL, command, template, CSV/formula), XSS and unsafe HTML, auth and authorization gaps (missing checks, IDOR, trusting client input for roles or prices), secrets in code or logs, SSRF, path traversal, unsafe deserialization, weak crypto or randomness for security uses, insecure defaults and permissive CORS, sensitive data in errors or analytics, new dependencies with known issues. Apply the blueprint's security rules.

Then walk the checklist for this stack in `stacks.md` (next to this file): read the section for the blueprint's `stack`, or the detected one, and check each item the diff touches.

## Bar

Report a finding only with a concrete exploit path: the attacker, the input, the steps, the impact. No theoretical "could be risky" items, no style, no hardening wishes. Confirm or refute automated findings by reading the code.

## Record

Inside a goal, write the findings to the plan folder (`review.md`) and add a bug test case for each critical one, with the exploit and the fix as its acceptance criteria. Critical = must fix before merge.

## Output

```
Findings:
  S<n> [High|Medium] <class> file:line — exploit: <who sends what, what happens>. Fix: <what>.
Pre-existing: <one line each, or none>
Verdict: CLEAN | FINDINGS
```
