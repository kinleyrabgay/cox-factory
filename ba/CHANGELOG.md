# Changelog

All notable changes to cox-ba are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com), and the project uses [Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.1.0] - 2026-12-09

First release as its own plugin. The business-analysis skills used to ship inside cox-factory; they now live here so developer and BA work never mix.

### Added

- `/cox-ba:setup`: creates `.cox/ba/` (story rules in `ba.yaml`, `PRODUCT.md`, `GLOSSARY.md`, area notes, a requirements folder) drafted from the repo's own docs and issues, plus the board, wiki and Asana links in `.cox/links.json`. Never overwrites what the team wrote.
- Skills: `discover`, `user-stories`, `story-review`, `process-map`, `gap-analysis`, `acceptance`, `ba-ops`.
- Agent: `ba-analyst`.

### Changed (compared with the same skills in cox-factory 0.5.0)

- Everything BA reads and writes is in `.cox/ba/`; requirements are `.cox/ba/requirements/R-<n>-<slug>.md`. Nothing reads or writes a developer's plan folder or blueprint.
- `ba-ops` runs in plain Claude Code: the board through `gh`, the wiki through a git clone, Asana through its MCP server.
