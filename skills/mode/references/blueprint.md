# Load the blueprint

The skills are the same for every project. The **blueprint** says how *this* project is built, and its rules win over a skill's defaults. Inside a `/cox:mode` or `/cox:lite` run it is already loaded; a skill run on its own loads it first.

1. Read `.cox/blueprint/blueprint.yaml`: the `commands` (lint, types, test, e2e, build, dev), the `rules` (cite them by id, e.g. `ARCH-2`; `block` rules are never broken), `surfaces` (where work is proven), `protected` and `generated` paths (never edit them), and `mirror` files (copy their patterns).
2. Read `.cox/blueprint/ARCHITECTURE.md` for the layers and data paths, and `.cox/blueprint/PRODUCT.md` for who the users are and what matters to them.
3. For each path the work touches, read the matching area doc in `.cox/blueprint/areas/` (its frontmatter `paths:` globs) and any ADR in `.cox/blueprint/adr/` it links.
4. Also read `CLAUDE.md` and `AGENTS.md` at the root and in the folders you touch.
5. **In a workspace** (`workspace.md`) there is one blueprint per repo: load the blueprint of each repo the task touches, from that repo's folder, and apply each only to that repo's files. A workspace folder has no blueprint of its own.
6. No blueprint: say so in one line, detect the stack from its files (`../../blueprint/stacks/`), use that preset's commands, and suggest `/cox:setup` at the end. Never invent project rules.

When sources disagree: the person's words in this conversation → the blueprint → the stack preset → the skill.
