import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Project } from '../src/core/project.js';
import { GoalStatus, HostTool, TaskKind, TaskStatus } from '../src/shared/enums.js';
import { PermissionGate } from '../src/server/agents/permission-gate.js';
import { SessionStore } from '../src/server/agents/session-store.js';
import { Team } from '../src/server/agents/team.js';
import { PreviewService } from '../src/server/preview/preview.service.js';
import type { Provider, RunRequest, RunResult } from '../src/server/providers/provider.js';
import { Hub } from '../src/server/realtime/hub.js';
import { NotificationService } from '../src/server/services/notification.service.js';
import { GoalRunner } from '../src/server/workflow/goal-runner.js';
import { parseAcceptance, requirementsOf } from '../src/server/workflow/prompts.js';
import { factoryRules } from '../src/server/workflow/factory.js';
import { analystGuard } from '../src/server/safety/analyst-guard.js';
import { RequirementsService } from '../src/server/requirements/requirements.service.js';
import { BA_SKILLS, ROLE_SKILLS, factorySkillNames, syncFactorySkills } from '../src/core/blueprint/factory-skills.js';
import { readPlanFolder } from '../src/core/blueprint/plan-folder.js';

type Script = (req: RunRequest, call: (tool: string, args: Record<string, unknown>) => Promise<string>) => Promise<string>;

class FakeProvider implements Provider {
  readonly id = 'fake';
  readonly calls: string[] = [];
  readonly prompts: Record<string, string[]> = {};
  constructor(private readonly scripts: Record<string, Script>) {}
  async run(req: RunRequest): Promise<RunResult> {
    this.calls.push(req.bot.role);
    (this.prompts[req.bot.role] ??= []).push(req.prompt);
    const call = (name: string, args: Record<string, unknown>) => {
      const tool = req.hostTools.find((t) => t.name === name);
      if (!tool) throw new Error(`${req.bot.id} has no tool ${name}`);
      return tool.handler(args);
    };
    return { ok: true, result: await (this.scripts[req.bot.role] ?? (async () => 'ok'))(req, call) };
  }
  async listModels() {
    return [];
  }
}

/** A dev team with a Business Analyst added (Discover and Accept steps): the BA mode template's bot, reporting to the lead. */
function addAnalyst(project: Project) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'templates', 'ba', 'bots', '01-business-analyst', 'bot.md'), 'utf8');
  const dir = path.join(project.paths.dir, 'bots', '02-business-analyst');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'bot.md'), src.replace('avatar: "BA"\n', 'avatar: "BA"\nreportsTo: team-lead\n'));
  syncFactorySkills(project);
}

function setup(scripts: Record<string, Script>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-ba-'));
  const project = new Project(root);
  project.init();
  addAnalyst(project);
  project.config.update({ permissionMode: 'auto' });
  const hub = new Hub(project.paths.runs);
  const provider = new FakeProvider(scripts);
  const notifications = new NotificationService(hub, project.paths.inboxFile);
  const team = new Team({
    project,
    hub,
    provider,
    previews: new PreviewService(hub),
    permissions: new PermissionGate(hub, () => project.config.get(), root),
    sessions: new SessionStore(project.paths.sessionsFile),
    notifications,
    boardChanged: () => {},
  });
  const runner = new GoalRunner({ project, team, hub, notifications, boardChanged: () => {} });
  return { root, project, hub, provider, notifications, runner, team };
}

const waitFor = async (cond: () => boolean, ms = 4000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

const goalIdOf = (prompt: string) => /goal (G-\d+)/.exec(prompt)![1];
const taskIdOf = (prompt: string) => /^# (?:Build|QA) (T-\d+)/m.exec(prompt)![1];

const REQUIREMENTS = [
  'Sure, here are the requirements.',
  '',
  '## Problem',
  'Finance re-types invoices into Excel every month.',
  '## User stories',
  '### US-1 Export invoices',
  'As an accountant, I want to export invoices, so that I can close the month.',
  '**Acceptance criteria**',
  '- Given 3 invoices, when I click Export, then I get a file with 3 rows',
].join('\n');

describe('business analyst', () => {
  it('joins a dev team as an add-on with its role skills and the BA avatar', () => {
    const { project } = setup({});
    const ba = project.bots.get('business-analyst')!;
    expect(ba.role).toBe('analyst');
    expect(ba.avatar).toBe('BA');
    expect(ba.tools).not.toContain('Bash');
    expect(ROLE_SKILLS.analyst).toEqual(expect.arrayContaining(['discover', 'user-stories', 'process-map', 'gap-analysis', 'acceptance']));
    expect(factorySkillNames()).toEqual(expect.arrayContaining(['discover', 'user-stories', 'process-map', 'gap-analysis', 'acceptance']));
    expect(factoryRules(ba)).toContain('As the business analyst');
  });

  it('discovers, plans from the requirements, then sends acceptance gaps back as bugs until the result passes', async () => {
    let accepts = 0;
    const { root, project, provider, runner } = setup({
      analyst: async (req) => {
        if (req.prompt.startsWith('# Discover')) return REQUIREMENTS;
        accepts++;
        return accepts === 1
          ? 'US-1 ❌ the file has no header row.\n\n```json\n{"verdict": "fail", "gaps": ["US-1: the export should have a header row — it has none"]}\n```'
          : 'US-1 ✅\n\n```json\n{"verdict": "pass", "gaps": []}\n```';
      },
      planner: async (req, call) => {
        const goalId = goalIdOf(req.prompt);
        await call(HostTool.PlanOverview, { goalId, markdown: '## What I heard\nExport invoices.' });
        const dev = JSON.parse(await call(HostTool.TaskCreate, { title: 'Export', kind: TaskKind.Dev, goalId, assignee: 'developer' }));
        await call(HostTool.TaskCreate, { title: 'Verify export', kind: TaskKind.QA, goalId, assignee: 'qa', dependsOn: [dev.id] });
        return 'Planned.';
      },
      developer: async (req, call) => {
        await call(HostTool.TaskUpdate, { id: taskIdOf(req.prompt), status: TaskStatus.Review });
        return 'Done.';
      },
      qa: async (req, call) => {
        await call(HostTool.TaskUpdate, { id: taskIdOf(req.prompt), status: TaskStatus.Done });
        return 'Passed.';
      },
      lead: async () => 'Report.',
    });

    const goal = runner.start('Let finance export invoices');
    expect(goal.ba).toBe(true);
    expect(goal.status).toBe(GoalStatus.Discovering);
    await waitFor(() => project.goals.get(goal.id)!.status === GoalStatus.AwaitingApproval);
    const planned = project.goals.get(goal.id)!;
    expect(planned.requirements!.startsWith('## Problem')).toBe(true); // preamble dropped
    expect(provider.prompts.planner![0]).toContain('Requirements from the business analyst');
    expect(provider.prompts.planner![0]).toContain('US-1 Export invoices');
    expect(readPlanFolder(root, planned).files['brief.md']).toContain('## Requirements (business analyst)');

    runner.approve(goal.id);
    await waitFor(() => project.goals.get(goal.id)!.status === GoalStatus.Done);
    const done = project.goals.get(goal.id)!;
    expect(provider.calls).toEqual(['analyst', 'planner', 'developer', 'qa', 'analyst', 'developer', 'qa', 'analyst', 'lead']);
    expect(done.acceptance).toMatchObject({ verdict: 'pass', round: 1 });
    const bug = project.tasks.list({ goalId: goal.id }).find((t) => t.kind === TaskKind.Bug)!;
    expect(bug.title).toContain('header row');
    expect(bug.assignee).toBe('developer');
    expect(readPlanFolder(root, done).files['review.md']).toContain('Acceptance (business analyst');
  });

  it('pauses when the acceptance report has no verdict', async () => {
    const { project, runner } = setup({
      analyst: async (req) => (req.prompt.startsWith('# Discover') ? REQUIREMENTS : 'Looks fine to me.'),
      planner: async (req, call) => {
        await call(HostTool.TaskCreate, { title: 'A', kind: TaskKind.Dev, goalId: goalIdOf(req.prompt), assignee: 'developer' });
        return 'ok';
      },
      developer: async (req, call) => {
        await call(HostTool.TaskUpdate, { id: taskIdOf(req.prompt), status: TaskStatus.Review });
        return 'ok';
      },
    });
    const goal = runner.start('Do A');
    await waitFor(() => project.goals.get(goal.id)!.status === GoalStatus.AwaitingApproval);
    runner.approve(goal.id);
    await waitFor(() => project.goals.get(goal.id)!.status === GoalStatus.Paused);
    expect(project.goals.get(goal.id)!.reason).toMatch(/without a verdict/);
  });

  it('writes a requirements pack without a goal, and starts a goal from it that skips Discover', async () => {
    const { root, project, provider, runner, team } = setup({
      analyst: async () => REQUIREMENTS,
      planner: async (req, call) => {
        await call(HostTool.TaskCreate, { title: 'A', kind: TaskKind.Dev, goalId: goalIdOf(req.prompt), assignee: 'developer' });
        return 'ok';
      },
    });
    const pushed: number[] = [];
    const packs = new RequirementsService({
      root,
      file: project.paths.requirementsFile,
      dir: project.paths.requirementsDir,
      bots: () => project.bots.list(),
      dispatch: (botId, text, o) => team.dispatch(botId, text, 'human', { cwd: o.cwd }),
      startGoal: (brief, title, reqs) => runner.start(brief, title, [], undefined, [], { requirements: reqs }),
      changed: (list) => pushed.push(list.length),
    });
    const pack = await packs.create('Customers want to export invoices');
    expect(pack.state).toBe('ready');
    expect(pack.id).toBe('R-1');
    expect(pack.file).toMatch(/^\.cox\/requirements\/R-1-customers-want-to-export-invoices\.md$/);
    expect(fs.readFileSync(path.join(root, pack.file), 'utf8')).toContain('US-1 Export invoices');
    expect(provider.prompts.analyst![0]).toContain('# Requirements pack');
    expect(pushed.length).toBeGreaterThan(0);

    const edited = packs.edit('r-1', `${pack.text}\n## Out of scope\n- PDF`);
    expect(edited.text).toContain('PDF');

    const { goal } = packs.toGoal('R-1');
    expect(goal.requirements).toContain('Out of scope');
    expect(goal.status).toBe(GoalStatus.Planning);
    await waitFor(() => project.goals.get(goal.id)!.status === GoalStatus.AwaitingApproval);
    expect(provider.calls.filter((r) => r === 'analyst')).toHaveLength(1); // no second Discover
    expect(() => packs.toGoal('R-1')).toThrow(/already goal/);
  });

  it('refuses a pack when the team has no analyst', () => {
    const { root, project, runner, team } = setup({});
    project.bots.delete('business-analyst');
    const packs = new RequirementsService({
      root,
      file: project.paths.requirementsFile,
      dir: project.paths.requirementsDir,
      bots: () => project.bots.list(),
      dispatch: (botId, text, o) => team.dispatch(botId, text, 'human', { cwd: o.cwd }),
      startGoal: (b, t) => runner.start(b, t),
    });
    expect(() => packs.create('x')).toThrow(/no business analyst/);
  });
});

describe('analyst guard', () => {
  const root = '/repo';
  it('blocks shell and code edits, allows requirement documents', () => {
    expect(analystGuard('Bash', { command: 'ls' }, [root])).toEqual({ block: expect.stringContaining('shell') });
    expect(analystGuard('Edit', { file_path: '/repo/src/app.ts' }, [root])).toEqual({ block: expect.stringContaining('requirement documents') });
    expect(analystGuard('Write', { file_path: '.plans/G-1-x/brief.md' }, [root])).toBeNull();
    expect(analystGuard('Write', { file_path: '.plan/G-1-x/brief.md' }, [root])).toBeNull(); // the old folder name
    expect(analystGuard('Write', { file_path: '/repo/.cox/requirements/R-1.md' }, [root])).toBeNull();
    expect(analystGuard('Write', { file_path: '/repo/.plans/../src/x.ts' }, [root])).toEqual({ block: expect.any(String) });
    expect(analystGuard('Read', { file_path: '/repo/src/app.ts' }, [root])).toBeNull();
    // A goal worktree and the project are both allowed roots.
    expect(analystGuard('Write', { file_path: '/wt/G-1/.plans/G-1-x/brief.md' }, ['/wt/G-1', root])).toBeNull();
  });
});

describe('acceptance verdict', () => {
  it('reads the last JSON block, and treats a fail without gaps as one gap', () => {
    expect(parseAcceptance('x\n```json\n{"verdict":"pass","gaps":[]}\n```')).toEqual({ verdict: 'pass', gaps: [] });
    expect(parseAcceptance('```json\n{"verdict":"fail","gaps":["a"]}\n```\nlater\n```json\n{"verdict":"pass"}\n```')).toEqual({ verdict: 'pass', gaps: [] });
    expect(parseAcceptance('```json\n{"verdict":"fail"}\n```')!.gaps).toHaveLength(1);
    expect(parseAcceptance('no verdict here')).toBeNull();
    expect(parseAcceptance('```json\n{"verdict":"maybe"}\n```')).toBeNull();
  });
  it('keeps the requirements from their first heading', () => {
    expect(requirementsOf('Here you go:\n\n## Problem\nx')).toBe('## Problem\nx');
    expect(requirementsOf('## Problem\nx')).toBe('## Problem\nx');
  });
});
