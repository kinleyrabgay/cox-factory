---
name: readback
description: Turn a raw brain dump into a clear statement of intent before any work starts. The person pours out what they want in their own words (messy, half-formed, mixed languages are fine); you read it back in your own words - the goal, the problem behind it, what done looks like, constraints, what is out, your assumptions and the few questions that matter - and confirm you understood before anything is built. Use for /readback, "in your own words", "do you understand what I mean", "here's my rough idea", or when a request is long, vague or holds several ideas at once.
argument-hint: '[your idea, in your own words]'
---

# Readback

**First, load the blueprint** (`../mode/references/blueprint.md`): this project's commands, rules (cite them by id) and product notes apply to everything below. Inside a `/cox:mode` or `/cox:lite` run it is already loaded.

Before work starts, read the request back so the person can see you understood it. Like a pilot repeating an instruction before acting on it: cheap to do, expensive to skip.

**Do no work in this skill.** No code, no files changed, no plans written until the person confirms. Reading the code to understand the request is fine.

## 1. Listen

Take everything the person gave you: the dump, files and links they named, earlier messages in this conversation. Raw language, typos, half sentences and other languages are all fine. Keep their own words for the things they named (feature names, screens, people, products): those are their vocabulary, not yours to rename.

If `.cox/blueprint/PRODUCT.md` exists, read it first: it says who the users are, what the product is for, and what has already been decided or ruled out. Use its words, and flag a request that goes against a past "no".

If the repo is at hand, check the parts of the request that depend on the code (does that screen exist, what is it called, is there already a flag for this) so the readback is grounded, not guessed. Keep it quick.

## 2. Read it back

Reply in exactly this shape. Short lines, plain words, no jargon the person did not use.

```
What I heard
<One or two sentences: what they want, in your own words.>

Why
<The problem behind it: who it hurts and how. If they did not say, your best guess, marked (guess).>

Done looks like
- <observable outcome 1>
- <observable outcome 2>

Constraints
- <limits they stated: time, stack, "don't touch X", budget> (or: none stated)

Not included
- <things a reader might assume are in, which you are leaving out> 

I'm assuming
- <each gap you filled yourself, so they can correct it>

Questions
1. <only what changes the work; each with your recommended answer> [recommended: …]
(at most 3; none if nothing is open)

Next
<the playbook this becomes: e.g. "/cox:mode feature, about 3 tasks" or "wayfinder: too big for one go">

Is that right? Correct anything, or say "yes".
```

**Show it when words won't do.** If an open question is about how something should look or behave (a layout, a flow, a format, a message), and a quick picture would settle it faster than a paragraph, make one before you ask: a screenshot of a throwaway mock, a sample output file, a 10-line script run, a fake CSV. Spend minutes, not hours. Save it under `.plans/<slug>/evidence/prototype/`, never in product code, and show it in the readback: "Like this?" This is part of the readback, not an extra stop.

Rules for a good readback:

- **Your words, their meaning.** Rephrase; do not copy their sentences back. If you can only repeat them, you have not understood yet.
- **Name the real need.** "Add a button to export" may really be "finance needs this data monthly". Say what you think the need is, marked as a guess when it is one.
- **Split mixed requests.** Two or more ideas in one dump: number them, give each its own "Done looks like", and say which you would do first and why.
- **Surface contradictions** gently: "You said X and also Y; I'm reading it as X. Right?"
- **Assumptions over questions.** Fill what you safely can and list it under "I'm assuming"; ask only what would change the work. Three questions at most.
- **No promises about effort** beyond the rough size in Next.

## 3. Loop until confirmed

- They correct something: update the readback and show only what changed, then ask again.
- They say yes (or "go", "correct", "exactly"): write the confirmed readback to `.plans/<slug>/brief.md` if this will become a goal (slug from the goal, kebab-case), then hand over to the playbook named in Next. Their raw words go under `## Original` at the bottom of `brief.md`, unchanged.
- They only wanted the readback: stop there.

## When /cox:mode runs it for you

`/cox:mode` runs a readback by itself when the request is a raw dump: no issue, error id or PR to anchor it, several ideas at once, or more than a few sentences of loose description. It happens at the Clarify step, after the scout has read the code, so the readback is grounded and its Questions include the scout's open questions. The readback **is** the Clarify gate: "yes" answers it, and no extra stop is added. A clear, anchored request (an issue number, an error, a one-line change) skips it and gets the usual one-line goal.

In an unattended run (a trigger, a schedule, the autonomous playbook) there is nobody to confirm. The readback is still written to `brief.md` and logged in `decisions.md` as `Ruling: read the request as <What I heard> — <why> — cost if wrong: <…>`, and the run continues on that reading.
