# Writing a blueprint

The factory is the same for every project. The blueprint tells it how *your* project is built, so a React repo gets React work, a Flutter repo gets Flutter work, and both follow your team's rules.

```
.cox/blueprint/
  blueprint.yaml    # machine part: stack, commands, rules, surfaces, protected, generated, mirror
  ARCHITECTURE.md   # prose: layers, data flow, how to add a feature
  areas/*.md        # optional: loaded only when a task touches their paths
  adr/*.md          # optional: decisions and why
  GLOSSARY.md       # optional: domain words
```

## Start with `/blueprint init`

Do not write it from scratch. `init` drafts it from your repo and asks you to confirm. Then refine by hand. The commands:

| Command | Does |
|---|---|
| `/blueprint init` | Draft from the repo, confirm with you |
| `/blueprint lint` | Check paths exist, commands run, rules have ids, no secrets |
| `/blueprint show src/features/billing` | Print exactly what an agent working there would load |
| `/blueprint learn` | Turn review findings that keep coming back into new rules |

## blueprint.yaml, key by key

```yaml
version: 1
stack: react          # picks defaults from a stack preset

commands:             # what agents run; use your real scripts
  dev: pnpm dev
  lint: pnpm lint
  types: pnpm tsc --noEmit
  test: pnpm test
  e2e: pnpm playwright test
  build: pnpm build
  generate: pnpm codegen
  test_fast: pnpm vitest related --run {files}   # optional: used between build waves; `test` still runs before the PR

surfaces:             # where work is proven; "done" means proven here
  ui: { kind: browser, url: "http://localhost:5173", widths: [375, 768, 1440], themes: [light, dark] }

rules:                # house rules; block = review fails, warn = review notes it
  - id: ARCH-1
    level: block
    rule: Components never fetch data; they use hooks from features/<name>/api.
    paths: ["src/**/*.tsx"]                          # optional: where it applies
    check: pnpm lint --rule no-restricted-imports    # optional: a tool enforces it
    source: CONTRIBUTING.md                          # optional: where it came from

protected: [package.json, pnpm-lock.yaml, ".github/**"]   # agents ask before editing
generated: ["src/gql/**"]                                 # agents never edit; they run commands.generate

mirror:               # one good, current example per kind of work; agents copy these
  feature: src/features/invoices
  hook: src/features/invoices/api/useInvoices.ts
  test: src/features/invoices/api/useInvoices.test.ts

git:    { base: main }   # runs work on your current branch; the factory never creates one
commit: { style: conventional, scopes: [ui, api, invoices] }
pr:     { template: .github/PULL_REQUEST_TEMPLATE.md, draft: false }
tracker: github

models:               # optional: the model each factory role runs on
  builder: sonnet     # roles: scout planner builder reviewer qa security adversary writer
  writer: haiku       # values: opus | sonnet | haiku | inherit | a full model id
```

Full annotated template: [`skills/blueprint/templates/blueprint.yaml`](../skills/blueprint/templates/blueprint.yaml).

### Writing good rules

- **One rule, one sentence, one id.** Reviews cite the id (`ARCH-1`), so findings are short and checkable.
- **`block` for things that must never merge**, `warn` for taste.
- **Prefer a `check`.** If a lint rule, type setting or script can enforce it, a tool catches it every time; a sentence in a prompt only usually does.
- **Write what is true now.** A rule the code already breaks everywhere teaches agents that rules are optional. Fix the code or drop the rule.
- **Pick mirror files you would be happy to see copied 50 times.**

## The same factory, different stacks

Only the blueprint changes. Some excerpts:

**Angular (Nx)**
```yaml
stack: angular
commands: { lint: "yarn nx affected -t lint", test: "yarn nx affected -t test", build: "yarn nx run shop:build" }
surfaces: { ui: { kind: browser, url: "http://localhost:4200", widths: [375, 768, 1440] } }
rules:
  - { id: ARCH-1, level: block, rule: "component → facade → bl → api; components never inject api services." }
  - { id: NG-2,  level: block, rule: "New state uses signals or the signal store; no new BehaviorSubject services." }
  - { id: I18N-1, level: block, rule: "Add keys to the source-language file only; translations come from the translation tool." }
generated: ["libs/shared/data-access/src/generated/**", "schema.graphql"]
```

**Next.js**
```yaml
stack: nextjs
rules:
  - { id: NX-1, level: block, rule: "Server Components by default; 'use client' only at the smallest interactive leaf." }
  - { id: NX-2, level: block, rule: "Mutations are Server Actions that validate with zod and check the session." }
```

**Flutter**
```yaml
stack: flutter
commands: { lint: "flutter analyze", test: "flutter test", generate: "dart run build_runner build -d" }
surfaces:
  mobile: { kind: emulator, devices: [phone, tablet], themes: [light, dark] }
  golden: { kind: golden, command: "flutter test --tags golden" }
rules:
  - { id: FL-1, level: block, rule: "Widgets read state through Cubits in lib/<feature>/cubit; never call repositories." }
generated: ["**/*.g.dart", "**/*.freezed.dart"]
```

**Node API**
```yaml
stack: node-api
surfaces: { api: { kind: http, base_url: "http://localhost:3000" } }
rules:
  - { id: API-1, level: block, rule: "Validate every request body with the route's zod schema." }
  - { id: API-3, level: block, rule: "Every handler checks the caller may access this resource (not just that they are logged in)." }
```

Ready-made presets for angular, react, nextjs, react-native, flutter, node-api, python and generic live in [`skills/blueprint/stacks/`](../skills/blueprint/stacks/). They are used when a repo has no blueprint, and as the starting point for `init`.

## ARCHITECTURE.md

The prose half. Agents read it before every task, so keep it under about 300 lines and true to today's code. Sections that pay off most:

- **Layers**, with the only directions calls may go, and the rule ids that enforce them.
- **Data flow** from backend to screen and back: fetching, caching, state, forms, errors.
- **Adding a feature**: the steps a teammate follows, with the mirror file for each.
- **Testing**: what is tested at which level, what never to mock.
- **Gotchas**: things that have bitten people, each with its file.

Template: [`skills/blueprint/templates/ARCHITECTURE.md`](../skills/blueprint/templates/ARCHITECTURE.md).

## Areas

Large repos have parts that work differently. Give each one an area doc; it loads only when a task touches its paths, which keeps every agent's context small.

```markdown
---
name: billing
paths: ["libs/billing/**", "src/features/billing/**"]
rules: [ARCH-1, MONEY-1]
---

# Billing

- MONEY-1 (block): amounts are integer minor units; never floats.
- New endpoint: mirror libs/billing/api/invoice.controller.ts
```

## How each agent uses it

| Agent | Reads |
|---|---|
| Scout | ARCHITECTURE, matching areas, rules, mirror |
| Planner | rules, mirror, layers: every phase names its layer and mirror |
| Builder | only the rules and areas for the paths it touches; `commands` after every slice |
| Reviewer | all rules in play: every finding cites a rule id |
| QA | `surfaces`, `commands.dev`, `commands.e2e` |
| Writer | the plan folder, diff and evidence; the doc files the Lead names |
| The Lead | `models`: the model it passes to each role's agent (defaults: opus for scout, planner, builder, reviewer, security, adversary; sonnet for QA; haiku for the writer) |
| Guard hook | `protected` (ask first), `generated` (blocked), `git.base` (no pushes to it) |
| `checks.mjs` | `commands.lint`, `types`, `test`, `build` and their optional `*_fast` variants: it runs them, and skips a command that already passed on exactly the same code |
| `risk.mjs` | `security_paths` and `high_risk_paths`: a change touching them always gets the security or adversary pass, whatever the agent thinks of it |

### Rules a tool enforces

A rule with `check` is enforced by a command, not by a reviewer remembering it. Prefer this for every `block` rule a linter can express, so a broken rule fails `lint` for people and agents alike:

```yaml
rules:
  - id: ARCH-2
    level: block
    rule: "Components never inject Apollo, HttpClient or any *Api service; they inject facades only."
    paths: ["libs/**/components/**/*.ts"]
    check: npx eslint --rule '{"no-restricted-imports": ["error", {"patterns": [{"group": ["**/services/*-bl", "**/services/*-api"], "message": "Components inject facades only (ARCH-1)"}]}]}' "libs/**/components/**/*.ts"
```

## Keeping it alive

- Run `/blueprint learn` every few runs. It reads past review rounds and proposes rules for findings that keep coming back, with a `check` where a tool could enforce them.
- When you merge an architecture change, update the blueprint in the same PR.
- `/blueprint lint` in CI catches stale paths and broken commands.
