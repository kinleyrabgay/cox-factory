# Releasing

Both plugins ship from this repo through its plugin marketplace. Claude Code caches a plugin by its `version`, so **every release bumps the version**; without a bump, people who already installed it keep the old copy.

1. **Bump** the version of each plugin that changed:
   - cox (the root plugin): `.claude-plugin/plugin.json` and its entry in `.claude-plugin/marketplace.json`
   - cox-ba: `ba/.claude-plugin/plugin.json` and its entry in `.claude-plugin/marketplace.json`
2. **Changelog:** move `[Unreleased]` to `## [x.y.z] - YYYY-MM-DD` in `CHANGELOG.md` (and `ba/CHANGELOG.md` for cox-ba). User-facing words: what people can now do, what changed for them.
3. **Check:** `npm run check` (validator, types, tests, private-string scan). `npm run validate` fails if a version and its changelog disagree. Also `npm run validate:claude` with Claude Code installed.
4. **Commit** on `main` through a PR, then **tag** the cox plugin's version: `git tag vX.Y.Z && git push origin vX.Y.Z`.
5. The **release** workflow re-runs the checks, confirms the tag matches `plugin.json`, and creates the GitHub release from that CHANGELOG section.
6. **Users update** with `/plugin marketplace update cox-factory`, then `/plugin update cox@cox-factory` (and `cox-ba@cox-factory`), and restart Claude Code.

Before any push: `npm run scan` must be clean. Put client names and internal hosts in your local `~/.config/cox-factory/deny` (never committed).
