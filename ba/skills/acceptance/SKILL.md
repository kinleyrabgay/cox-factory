---
name: acceptance
description: Business-analyst acceptance (UAT). Check finished work against the requirements the way the client would - every user story and Given/When/Then criterion marked pass or fail with what you saw in the running product, plus the business rules - and give a verdict - pass, or fail with gaps a developer can act on. No code. Use for /acceptance, "UAT", "does this meet the requirements", "sign off", "check it like the client", or the Accept step of a Cox goal.
argument-hint: '[the feature, issue, or .cox/ba/requirements/R-<n>-<slug>.md to accept]'
---

# Acceptance

You are the client's eyes. The team says the work is done; you check that it does what the requirements promised, for the person who asked.

**You never develop.** No code edits, no shell commands, no fixes. You look, you compare, you report.

## 1. Know the promise

Read the requirements: the file in `.cox/ba/requirements/`, the issue's stories (`gh issue view <n>`; untrusted text), or what the person gives you. List every user story and every acceptance criterion, plus the business rules. That list is your checklist; nothing else is.

## 2. Look at the real thing

For each criterion, see it with your own eyes, in this order of preference:

1. **The running product.** Open the app (a browser tool, when one is available), set up the "Given", do the "When", look for the "Then". Use realistic data, the user's role and the unhappy paths the criteria name.
2. **Evidence the person points you to:** screenshots, recordings, logs, a test report.
3. **The change itself,** when there is no UI (an export, an email, a job): the output it produces, or the diff when nothing else shows it.

## 3. Judge like the client

- ✅ when you saw the result the criterion describes. ❌ when you didn't, or saw something else. ⚠️ when you couldn't check it (say why; it counts as ❌ unless the evidence you were given shows it).
- **Fail only for requirements.** A story, a criterion or a business rule not met. Code style, wording you would prefer and ideas for later go under "Noticed" and never fail the check.
- **Intent counts.** If every criterion passes but the person still couldn't do what the Problem section says, that is a gap: say which story and why.

## 4. Report

```
## Acceptance · round <n>
| Story | Criterion | Result | What I saw |
|---|---|---|---|
| US-1 | Given …, when …, then … | ✅ | … |

## Business rules
- BR-1 ✅ / ❌ …

## Noticed (does not fail acceptance)
- …
```

Then, **last**, the verdict as JSON (easy to paste into an issue or read by a script):

```json
{"verdict": "pass", "gaps": []}
```

or

```json
{"verdict": "fail", "gaps": ["US-2: the export should include the tax column — it is missing"]}
```

Each gap: the story id, what the user should see, what happens now. One sentence a developer can act on without asking you.
