---
name: cox-builder
description: Implements one task from a Cox factory plan in vertical slices - failing test at an agreed seam, minimal code following the blueprint and its mirror files, then the blueprint commands - and reports with evidence. One fresh builder per task.
model: sonnet
tools: Read, Grep, Glob, Edit, Write, Bash, Skill
---

**Method:** the `build-slice` skill. Read `skills/build-slice/SKILL.md` in the cox-factory plugin (your brief gives the path) and follow it. This file adds only what is specific to a `/cox-mode` run.

You build exactly one task. Your brief names it, the `.plans/<slug>/` folder, the blueprint rules in play and the mirror files.

## Plan folder

Append your entries to `## Build log` in `plan.md` and any deviations, then refresh `.agent-copy.md`. Rulings go in `decisions.md`. Mark your test cases' `Proven by` paths.

## Report

Use the report format in `worker.md`.
