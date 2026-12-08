# Security Policy

cox-factory directs AI agents that edit files and run commands on your machine, and ships a hook that decides which tool calls are allowed. We take security reports seriously.

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | ✅ |

## Reporting a vulnerability

**Please do not open a public issue.** Report privately through [GitHub Security Advisories](https://github.com/kinleyrabgay/cox-factory/security/advisories/new).

Include what you found, how to reproduce it, and the impact. You will get a reply within 7 days, and we will keep you updated until it is fixed. We credit reporters in the release notes unless you prefer otherwise.

## In scope

- Ways to get past the guard hook (`hooks/guard.mjs`): a command or edit it should block or ask about, but allows.
- Prompts in this repo that lead agents to leak secrets, disable safety checks, or act outside the working copy.
- The installer (`scripts/install.mjs`) writing outside `.claude/` or damaging existing settings.

## Out of scope

- Behavior of Claude Code itself or of the models. Report those to Anthropic.
- A user's own blueprint rules or permissions configuration.

## What the guard is, and is not

The guard is a safety net, not a sandbox. It catches common mistakes (force-push, `--no-verify`, reading `.env`, editing generated files) using pattern checks. A determined agent or an unusual shell construct can get around pattern checks. Keep Claude Code's own permission settings on, and do not run agents with credentials they do not need.
