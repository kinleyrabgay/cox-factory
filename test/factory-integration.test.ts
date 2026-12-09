import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Project } from '../src/core/project.js';
import { blueprintContext, commandsLine, lintBlueprint, loadBlueprint, summarizeBlueprint } from '../src/core/blueprint/blueprint.js';
import { blueprintStacks, detectStack, initBlueprint } from '../src/core/blueprint/init.js';
import { acceptEdits, AGENT_COPY, appendBuildLog, lineDiff, personEdits, planDir, readPlanFolder, renderBrief, savePlan, sections, writePlanFolder } from '../src/core/blueprint/plan-folder.js';
import { GoalStatus, HostTool, TaskKind, TaskStatus } from '../src/shared/enums.js';
import type { Bot, Goal, Task } from '../src/shared/types/index.js';
import { buildContext } from '../src/server/agents/context-builder.js';
import { PermissionGate } from '../src/server/agents/permission-gate.js';
import { SessionStore } from '../src/server/agents/session-store.js';
import { Team } from '../src/server/agents/team.js';
import { PreviewService } from '../src/server/preview/preview.service.js';
import type { Provider, RunRequest, RunResult } from '../src/server/providers/provider.js';
import { Hub } from '../src/server/realtime/hub.js';
import { factoryGuard } from '../src/server/safety/factory-guard.js';
import { NotificationService } from '../src/server/services/notification.service.js';
import { factoryRules } from '../src/server/workflow/factory.js';
import { GoalRunner } from '../src/server/workflow/goal-runner.js';

const tmp = (p = 'cox-fx-') => fs.mkdtempSync(path.join(os.tmpdir(), p));

const BLUEPRINT = `version: 1
name: shop
stack: react
commands:
  lint: npm run lint
  test: npx vitest run
surfaces:
  ui: { kind: browser, url: "http://localhost:5173" }
rules:
  - { id: RX-1, level: block, rule: "Components do not fetch directly." }
protected: [package.json]
generated: ["src/gql/**"]
mirror:
  component: src/Button.tsx
git:
  base: develop
`;

function withBlueprint(root = tmp()) {
  const dir = path.join(root, '.cox', 'blueprint');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'blueprint.yaml'), BLUEPRINT);
  fs.writeFileSync(path.join(dir, 'ARCHITECTURE.md'), '# Architecture\nFeature folders.');
  fs.writeFileSync(path.join(dir, 'PRODUCT.md'), '# Product\nShop admins keep prices current.');
  return root;
}

const goal = (over: Partial<Goal> = {}) =>
  ({ id: 'G-7', title: 'Export reports as CSV', brief: 'i want csv export on reports pls', plan: '## What I heard\nAdmins want a CSV of the report.\n## Done looks like\n- A CSV downloads from Reports\n## Approach\nAdd a button.', ...over }) as Goal;
const task = (over: Partial<Task> = {}) =>
  ({ id: 'T-1', title: 'Add export button', kind: TaskKind.Dev, status: TaskStatus.Todo, order: 1, description: 'Button on Reports.', acceptance: [{ text: 'CSV downloads', done: false }], files: ['src/Reports.tsx'], dependsOn: [], log: [], ...over }) as Task;

describe('blueprint', () => {
  it('loads, summarizes and renders the blueprint for prompts', () => {
    const root = withBlueprint();
    const bp = loadBlueprint(root)!;
    expect(bp.data.stack).toBe('react');
    expect(commandsLine(bp)).toBe('lint: `npm run lint` · test: `npx vitest run`');
    const block = blueprintContext(bp);
    expect(block).toContain('RX-1 [block] Components do not fetch directly.');
    expect(block).toContain('**Protected** (ask before editing): `package.json`');
    expect(block).toContain('Shop admins keep prices current.');
    const s = summarizeBlueprint(root);
    expect(s.exists).toBe(true);
    expect(s.issues.map((i) => i.message)).toEqual(['Mirror "component" points at src/Button.tsx, which does not exist.']);
  });

  it('reports a missing blueprint and bad YAML', () => {
    expect(loadBlueprint(tmp())).toBeNull();
    expect(summarizeBlueprint(tmp()).exists).toBe(false);
    const root = withBlueprint();
    fs.writeFileSync(path.join(root, '.cox/blueprint/blueprint.yaml'), 'stack: [unclosed');
    expect(lintBlueprint(root, loadBlueprint(root)!).some((i) => i.level === 'error' && i.message.startsWith('blueprint.yaml:'))).toBe(true);
  });

  it('starts a blueprint from a detected stack preset without overwriting', () => {
    const root = tmp();
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ dependencies: { next: '15', react: '19' } }));
    expect(detectStack(root)).toBe('nextjs');
    expect(blueprintStacks()).toEqual(expect.arrayContaining(['angular', 'flutter', 'nextjs', 'react', 'generic']));
    const out = initBlueprint(root);
    expect(out.stack).toBe('nextjs');
    expect(out.created).toHaveLength(3);
    const s = summarizeBlueprint(root);
    expect(s.stack).toBe('nextjs');
    expect(Object.keys(s.commands).length).toBeGreaterThan(2);
    expect(s.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(s.issues.map((i) => i.message)).toEqual(expect.arrayContaining([expect.stringContaining('PRODUCT.md is still the template')]));
    expect(initBlueprint(root).skipped).toHaveLength(3);
    expect(() => initBlueprint(tmp(), 'cobol')).toThrow(/Unknown stack/);
  });
});

describe('plan folder', () => {
  it('writes brief, plan, decisions and review, and ignores the agent copy', () => {
    const root = tmp();
    const dir = writePlanFolder(root, goal(), [task()]);
    expect(path.relative(root, dir)).toBe(path.join('.plans', 'g-7-export-reports-as-csv'));
    for (const f of ['brief.md', 'plan.md', 'decisions.md', 'review.md', AGENT_COPY]) expect(fs.existsSync(path.join(dir, f))).toBe(true);
    expect(fs.readFileSync(path.join(root, '.plans/.gitignore'), 'utf8')).toContain(AGENT_COPY);
    const brief = fs.readFileSync(path.join(dir, 'brief.md'), 'utf8');
    expect(brief).toContain('## What I heard\nAdmins want a CSV');
    expect(brief).toContain('## Original\ni want csv export on reports pls');
    expect(brief).not.toContain('Add a button');
    expect(fs.readFileSync(path.join(dir, 'plan.md'), 'utf8')).toContain('- [ ] CSV downloads');
  });

  it('finds the person’s edits, logs them, and keeps its own build log out of them', () => {
    const root = tmp();
    const g = goal();
    const dir = writePlanFolder(root, g, [task()]);
    expect(personEdits(root, g)).toBeNull();
    appendBuildLog(root, g, 'T-1 built');
    expect(personEdits(root, g)).toBeNull();

    const plan = fs.readFileSync(path.join(dir, 'plan.md'), 'utf8');
    savePlan(root, g, plan.replace('Add a button.', 'Add a button in the toolbar, not the footer.'));
    const edit = personEdits(root, g)!;
    expect(edit.added).toEqual(['Add a button in the toolbar, not the footer.']);
    expect(edit.removed).toEqual(['Add a button.']);
    appendBuildLog(root, g, 'T-2 built');
    expect(personEdits(root, g)!.added).toEqual(edit.added);

    acceptEdits(root, g, edit);
    expect(personEdits(root, g)).toBeNull();
    expect(fs.readFileSync(path.join(dir, 'decisions.md'), 'utf8')).toMatch(/Plan edit \(by the person, applied\): \+ Add a button in the toolbar/);
    const folder = readPlanFolder(root, g);
    expect(folder.path).toBe('.plans/g-7-export-reports-as-csv');
    expect(folder.files['plan.md']).toContain('T-2 built');
  });

  it('does not overwrite the person’s plan.md when the team replans', () => {
    const root = tmp();
    const g = goal();
    const dir = writePlanFolder(root, g, [task()]);
    const plan = fs.readFileSync(path.join(dir, 'plan.md'), 'utf8');
    savePlan(root, g, plan.replace('Add a button.', 'Add a button in the toolbar.'));
    const mine = fs.readFileSync(path.join(dir, 'plan.md'), 'utf8');
    writePlanFolder(root, g, [task({ title: 'Something new' })]);
    expect(fs.readFileSync(path.join(dir, 'plan.md'), 'utf8')).toBe(mine);
    expect(fs.readFileSync(path.join(dir, AGENT_COPY), 'utf8')).toBe(plan);
    expect(personEdits(root, g)!.added).toEqual(['Add a button in the toolbar.']);
  });

  it('keeps the folder when the title changes, and refuses edits before a plan exists', () => {
    const root = tmp();
    writePlanFolder(root, goal(), []);
    expect(planDir(root, goal({ title: 'Something else' }))).toBe(path.join(root, '.plans', 'g-7-export-reports-as-csv'));
    expect(() => savePlan(tmp(), goal(), 'x')).toThrow(/no plan folder/);
  });

  it('helpers: sections, line diff, brief without a readback', () => {
    expect(sections('## A\none\n## B\ntwo\n### C\nthree', ['C', 'A'])).toBe('## C\nthree\n\n## A\none');
    expect(lineDiff('a\nb\nb', 'b\nc')).toEqual({ added: ['c'], removed: ['a', 'b'] });
    expect(renderBrief(goal({ plan: '' }))).toContain('_The readback appears here');
  });
});

describe('guard and rules in Cox', () => {
  it('applies the cox-factory guard with the blueprint', () => {
    const root = withBlueprint();
    expect(factoryGuard('Bash', { command: 'git commit --no-verify -m x' }, root)).toEqual({ block: expect.stringContaining('--no-verify') });
    expect(factoryGuard('Bash', { command: 'git push origin develop' }, root)).toEqual({ block: expect.stringContaining('develop') });
    expect(factoryGuard('Edit', { file_path: path.join(root, 'package.json'), new_string: 'x' }, root)).toEqual({ ask: expect.stringContaining('protected') });
    expect(factoryGuard('Write', { file_path: path.join(root, 'src/gql/types.ts'), content: 'x' }, root)).toEqual({ block: expect.stringContaining('generated') });
    expect(factoryGuard('Bash', { command: 'npm test' }, root)).toBeNull();
    // Worktree elsewhere, blueprint in the project.
    const wt = tmp();
    expect(factoryGuard('Edit', { file_path: path.join(wt, 'package.json'), new_string: 'x' }, wt, root)).toEqual({ ask: expect.any(String) });
  });

  it('the permission gate denies what the guard blocks and asks for what it asks', async () => {
    const root = tmp();
    const project = new Project(root);
    project.init();
    project.config.update({ permissionMode: 'auto' });
    const hub = new Hub(project.paths.runs);
    const gate = new PermissionGate(hub, () => project.config.get(), root);
    gate.useFactoryGuard((_bot, tool, input) => factoryGuard(tool, input, root));
    const signal = new AbortController().signal;
    expect(await gate.ask('dev', 'Bash', { command: 'git push --force origin feat' }, signal)).toEqual({ allow: false, message: expect.stringContaining('cox-factory guard: Force-push') });
    expect(await gate.ask('dev', 'Bash', { command: 'npm test' }, signal)).toEqual({ allow: true });
    let requestId = '';
    hub.onEvent((e) => {
      if (e.type === 'permission_request' || (e as { requestId?: string }).requestId) requestId = (e as { requestId: string }).requestId;
    });
    const pending = gate.ask('dev', 'Bash', { command: 'git reset --hard' }, signal);
    await new Promise((r) => setTimeout(r, 0));
    expect(gate.pendingRequests().map((p) => p.tool)).toEqual(['Bash']);
    gate.resolve(gate.pendingRequests()[0]!.requestId, true, true);
    expect(await pending).toEqual({ allow: true });
    expect(requestId).not.toBe('');
  });

  it('every bot gets factory rules for its role, and the blueprint', () => {
    const bot = (role: string) => ({ id: role, name: role, role, tools: [], reportsTo: undefined }) as unknown as Bot;
    expect(factoryRules(bot('planner'))).toContain('## What I heard');
    expect(factoryRules(bot('qa'))).toContain('Intent: ✅');
    expect(factoryRules(bot('developer'))).toContain('one failing test');
    expect(factoryRules(bot('designer'))).not.toContain('### As');
    const ctx = buildContext(bot('developer'), [bot('developer')], '/nope/CLAUDE.md', [], '', '', '## Project blueprint (x)');
    expect(ctx).toContain('their edits win over your instructions');
    expect(ctx).toContain('## Project blueprint (x)');
  });
});

type Script = (req: RunRequest, call: (tool: string, args: Record<string, unknown>) => Promise<string>) => Promise<string>;

class FakeProvider implements Provider {
  readonly id = 'fake';
  readonly prompts: Record<string, string[]> = {};
  constructor(private readonly scripts: Record<string, Script>) {}
  async run(req: RunRequest): Promise<RunResult> {
    (this.prompts[req.bot.role] ??= []).push(req.prompt);
    const call = (name: string, args: Record<string, unknown>) => req.hostTools.find((t) => t.name === name)!.handler(args);
    return { ok: true, result: await (this.scripts[req.bot.role] ?? (async () => 'ok'))(req, call) };
  }
  async listModels() {
    return [];
  }
}

const waitFor = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe('goal runner with the factory', () => {
  it('writes the plan folder, feeds the person’s edits to the builder, and records QA and the final review', async () => {
    const root = withBlueprint();
    const project = new Project(root);
    project.init();
    project.config.update({ permissionMode: 'auto' });
    const hub = new Hub(project.paths.runs);
    const id = (p: string) => /goal (G-\d+)/.exec(p)![1]!;
    const tid = (p: string) => /^# (?:Build|QA) (T-\d+)/m.exec(p)![1]!;
    const provider = new FakeProvider({
      planner: async (req, call) => {
        const goalId = id(req.prompt);
        await call(HostTool.PlanOverview, { goalId, markdown: '## What I heard\nA divide function.\n## Done looks like\n- divide(6, 3) is 2\n## Approach\nPlain function.' });
        const dev = JSON.parse(await call(HostTool.TaskCreate, { title: 'Add divide', kind: TaskKind.Dev, goalId, assignee: 'developer', acceptance: ['throws on 0'] }));
        await call(HostTool.TaskCreate, { title: 'Verify divide', kind: TaskKind.QA, goalId, assignee: 'qa', dependsOn: [dev.id] });
        return 'Planned.';
      },
      developer: async (req, call) => {
        await call(HostTool.TaskUpdate, { id: tid(req.prompt), status: TaskStatus.Review });
        return 'Built divide.';
      },
      qa: async (req, call) => {
        await call(HostTool.TaskUpdate, { id: tid(req.prompt), status: TaskStatus.Done });
        return 'All criteria pass.\nIntent: ✅';
      },
      lead: async () => '**Outcome**: divide added.\n**Intent**: ✅ solves the brief.',
    });
    const notifications = new NotificationService(hub, project.paths.inboxFile);
    const team = new Team({ project, hub, provider, previews: new PreviewService(hub), permissions: new PermissionGate(hub, () => project.config.get(), root), sessions: new SessionStore(project.paths.sessionsFile), notifications, boardChanged: () => {} });
    const runner = new GoalRunner({ project, team, hub, notifications, boardChanged: () => {} });

    const g = runner.start('make a divide thing');
    await waitFor(() => project.goals.get(g.id)!.status === GoalStatus.AwaitingApproval);
    expect(provider.prompts.planner![0]).toContain('## What I heard');
    const folder = runner.planFolder(g.id);
    expect(folder.exists).toBe(true);
    expect(folder.files['brief.md']).toContain('## Original\nmake a divide thing');

    runner.editPlan(g.id, folder.files['plan.md']!.replace('Plain function.', 'Plain function, no classes.'));
    expect(runner.planFolder(g.id).edited?.added).toEqual(['Plain function, no classes.']);
    runner.approve(g.id);
    await waitFor(() => project.goals.get(g.id)!.status === GoalStatus.Done);

    const build = provider.prompts.developer![0]!;
    expect(build).toContain(`## Plan folder: \`${folder.path}/\``);
    expect(build).toContain('+ Plain function, no classes.');
    expect(build).toContain('lint: `npm run lint`');
    expect(provider.prompts.qa![0]).toContain('Intent check');
    expect(provider.prompts.lead![0]).toContain('**Intent**');

    const after = runner.planFolder(g.id);
    expect(after.edited).toBeNull();
    expect(after.files['decisions.md']).toMatch(/Plan and readback approved[\s\S]*Plan edit \(by the person, applied\)/);
    expect(after.files['plan.md']).toContain('Built divide.');
    expect(after.files['review.md']).toContain('Intent: ✅');
    expect(after.files['review.md']).toContain('Final review (spec · quality · intent)');
  });
});

describe('factory skills in Cox', () => {
  it('a new project gets the factory skills, assigned by role, never cox-mode', async () => {
    const { syncFactorySkills, factorySkillNames } = await import('../src/core/blueprint/factory-skills.js');
    const p = new Project(tmp());
    p.init();
    const lib = p.library.list().map((s) => s.name);
    expect(lib).toEqual(expect.arrayContaining(['plan', 'build-slice', 'review', 'prove', 'security-pass', 'debug', 'readback', 'blueprint', 'git-workflow']));
    expect(lib).not.toContain('cox-mode');
    expect(lib).not.toContain('planning');
    expect(factorySkillNames()).not.toContain('cox-mode');
    expect(p.bots.get('planner')!.skills).toEqual(expect.arrayContaining(['readback', 'plan']));
    expect(p.bots.get('developer')!.skills).toEqual(expect.arrayContaining(['build-slice', 'debug']));
    expect(p.bots.get('qa')!.skills).toContain('prove');
    // Supporting files come along (the blueprint skill's presets).
    expect(fs.existsSync(path.join(p.paths.skills, 'blueprint', 'stacks', 'react.yaml'))).toBe(true);
    expect(fs.readFileSync(path.join(p.paths.skills, 'plan', 'SKILL.md'), 'utf8')).toMatch(/^source: cox-factory$/m);
    expect(syncFactorySkills(p)).toEqual({ added: [], updated: [], kept: [], assigned: [] });
  });

  it('keeps your edits and removals, updates untouched skills', async () => {
    const { syncFactorySkills } = await import('../src/core/blueprint/factory-skills.js');
    const p = new Project(tmp());
    p.init();
    const planFile = path.join(p.paths.skills, 'plan', 'SKILL.md');
    fs.writeFileSync(planFile, fs.readFileSync(planFile, 'utf8').replace('# Plan', '# Plan (our way)'));
    // An untouched skill from an older factory version: stamped hash matches its body, body differs from the package.
    const proveFile = path.join(p.paths.skills, 'prove', 'SKILL.md');
    const old = fs.readFileSync(proveFile, 'utf8').replace(/^sha256: .*$/m, '').replace(/\n# Prove[\s\S]*$/, '\n# Prove\nold text\n');
    const { createHash } = await import('node:crypto');
    fs.writeFileSync(proveFile, old.replace('---\n# Prove', `sha256: ${createHash('sha256').update('# Prove\nold text').digest('hex').slice(0, 16)}\n---\n# Prove`));
    p.bots.update('qa', { skills: p.bots.get('qa')!.skills.filter((s) => s !== 'prove') });
    fs.rmSync(path.join(p.paths.skills, 'debug'), { recursive: true });

    const out = syncFactorySkills(p);
    expect(out.kept).toEqual(['plan']);
    expect(out.updated).toEqual(['prove']);
    expect(out.added).toEqual(['debug']);
    expect(out.assigned).toEqual([]);
    expect(p.bots.get('qa')!.skills).not.toContain('prove');
    expect(fs.readFileSync(planFile, 'utf8')).toContain('(our way)');
    expect(fs.readFileSync(proveFile, 'utf8')).toContain('Intent check');
    expect(syncFactorySkills(p, { force: true }).updated).toEqual(['plan']);
  });

  it('a skill of your own with a factory name is never replaced', async () => {
    const { syncFactorySkills } = await import('../src/core/blueprint/factory-skills.js');
    const p = new Project(tmp());
    p.init();
    p.library.delete('review');
    p.library.save({ name: 'review', description: 'Ours', body: '# Our review' });
    expect(syncFactorySkills(p, { force: true }).kept).toContain('review');
    expect(p.library.get('review')!.body).toBe('# Our review');
  });
});
