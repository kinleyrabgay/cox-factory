# Installation

cox-factory runs inside [Claude Code](https://code.claude.com). Pick one way to install it.

| Way | Commands you type | Best for |
|---|---|---|
| [A. Plugin](#a-plugin-recommended) | `/cox:mode`, `/cox:readback`, `/cox:blueprint` | Trying it, keeping it updated with one command |
| [B. Project install](#b-project-install-short-names) | `/mode`, `/blueprint` | Daily use with short names, committing the setup with the repo |
| [C. Team setup](#c-team-setup) | either | Making every teammate get it automatically |

**You need:** Claude Code (recent version), Git, and Node.js 18 or newer (for the guard hook and the installer). Check with `claude --version` and `node --version`.

---

## A. Plugin (recommended)

Inside Claude Code:

```
/plugin marketplace add kinleyrabgay/cox-factory
/plugin install cox@cox-factory
```

Or from your terminal, without opening Claude Code:

```bash
claude plugin marketplace add kinleyrabgay/cox-factory
claude plugin install cox@cox-factory                 # for you, in every project
claude plugin install cox@cox-factory --scope project # only this repo, shared through .claude/settings.json
```

Restart Claude Code, then check it loaded:

```
/plugin                      # cox (from the cox-factory marketplace) should be listed and enabled
/cox:mode        # type the start of it; it should autocomplete
```

Plugin commands always carry the plugin name in front. That is how Claude Code keeps plugins from clashing. If you want the short names, use B.

**Optional connections** (each person, once; skills tell you when one is missing):

```bash
claude mcp add --transport http figma https://mcp.figma.com/mcp   # /cox:ui-audit and the ui playbook read Figma nodes
gh auth refresh -s project                                        # /cox:tasks reads GitHub Projects boards
```

Sentry: its MCP server, `sentry-cli login`, or `SENTRY_AUTH_TOKEN` in your shell. The browser for QA (Playwright) comes with the plugin. Run `/cox:setup --check` to see what is connected.

**Update:**

```bash
claude plugin marketplace update cox-factory
claude plugin update cox@cox-factory     # then restart Claude Code
```

Claude Code leaves auto-update off for third-party marketplaces. To turn it on: `/plugin` → Marketplaces → `cox-factory` → Enable auto-update.

**Remove:**

```bash
claude plugin uninstall cox@cox-factory
claude plugin marketplace remove cox-factory
```

---

## B. Project install (short names)

Copies the skills, agents and guard hook into a project's `.claude/` folder, so the commands drop the prefix: `/mode`, `/lite`, `/readback`, `/blueprint`.

```bash
git clone https://github.com/kinleyrabgay/cox-factory ~/.cox-factory
cd path/to/your-project
node ~/.cox-factory/scripts/install.mjs
```

What it writes:

```
your-project/.claude/
  skills/mode/      skills/readback/      skills/blueprint/
  agents/cox-*.md       (7 agents)
  hooks/cox-guard.mjs
  settings.json         (adds one PreToolUse hook; your existing settings are kept, a .bak copy is made)
```

Options:

```bash
node ~/.cox-factory/scripts/install.mjs path/to/project   # install into another folder
node ~/.cox-factory/scripts/install.mjs --global          # into ~/.claude, for every project on this machine
node ~/.cox-factory/scripts/install.mjs --no-hooks        # skip the guard hook
```

Commit `.claude/skills`, `.claude/agents`, `.claude/hooks` and `.claude/settings.json` if you want teammates to get the same setup from the repo.

**Update:** pull and run the installer again. It overwrites its own files and never adds the hook twice.

```bash
git -C ~/.cox-factory pull && node ~/.cox-factory/scripts/install.mjs
```

**Remove:** delete `.claude/skills/mode`, `.claude/skills/blueprint`, `.claude/agents/cox-*.md` and `.claude/hooks/cox-guard.mjs`, then remove the `cox-guard.mjs` entry from `.claude/settings.json`.

---

## C. Team setup

Add this to the repo's `.claude/settings.json` and commit it. When a teammate opens the repo in Claude Code and trusts the folder, Claude Code offers to install the marketplace and enables the plugin.

```json
{
  "extraKnownMarketplaces": {
    "cox-factory": {
      "source": { "source": "github", "repo": "kinleyrabgay/cox-factory" }
    }
  },
  "enabledPlugins": {
    "cox@cox-factory": true
  }
}
```

Then commit the project's blueprint (`.cox/blueprint/`, see [Writing a blueprint](blueprint.md)) so every teammate's runs follow the same rules.

---

## Check the install

Open Claude Code in a project and run:

```
/blueprint show          # or /cox:blueprint show
```

With no blueprint yet it offers to create one. That means the skills are loaded. To check the guard hook, ask Claude to run `git push origin main`; it should be blocked with a message starting `cox-factory guard:`.

Next: [Getting started](getting-started.md).
