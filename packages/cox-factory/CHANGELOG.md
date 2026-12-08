# Changelog

All notable changes are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com), and the project uses [Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.1.0] - 2026-12-08

First public release.

### Added

- `/cox-mode`: the factory entry point, with ten laws, a router, the default pipeline, the four stops and delegation rules.
- Worker contract (`worker.md`) that every subagent reads first, with a fixed report format.
- 11 playbooks: bug-fix, feature, wayfinder, ui, refactor, perf, quick, triage, babysit, autonomous, investigate.
- References: plan template, rulings ledger, evidence standard, capped review and fix loop, PR body.
- `/blueprint` with `init`, `lint`, `show` and `learn`, templates for `blueprint.yaml`, `ARCHITECTURE.md`, area docs and ADRs.
- Stack presets: angular, react, nextjs, react-native, flutter, node-api, python, generic.
- 7 agents: cox-scout, cox-planner, cox-builder, cox-reviewer, cox-qa, cox-security, cox-adversary.
- Guard hook (`hooks/guard.mjs`), dependency-free, reading `protected`, `generated` and `git.base` from the blueprint.
- `scripts/install.mjs` for project or global installs with short command names.
- Docs: installation, getting started, examples, writing a blueprint, troubleshooting.

[Unreleased]: https://github.com/kinleyrabgay/cox-factory/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/kinleyrabgay/cox-factory/releases/tag/v0.1.0
