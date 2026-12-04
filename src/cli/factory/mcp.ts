import readline from 'node:readline';
import { z } from 'zod';
import { handleMcpRequest, type JsonRpcRequest } from '../../server/providers/host-bridge.js';
import type { HostToolDef } from '../../server/providers/provider.js';
import type { BudgetSummary, Goal, GoalChanges, GoalTemplateList, InboxView, Task } from '../../shared/types/index.js';
import { CoxClient, goalId } from './client.js';
import { findGoal, sendFeedback, ship } from './ops.js';
import { changesText, goalDetail, goalList, inboxText } from './render.js';
import { inboxFor, watchGoal } from './watch.js';

export const MCP_SERVER_NAME = 'cox';

/** Told to Claude Code when it connects: what Cox is and how to drive it. */
export const MCP_INSTRUCTIONS = `Cox is a software factory: a team of bots (Planner, Developer, QA, Security, Team Lead) that turns a goal into a reviewed change on its own git branch: plan, human approval, build, security review, tests, proof of work, report, then a PR.
Use it for work worth handing off (a feature, a bug fix, a refactor across files), not for quick edits you can make yourself.
Flow: cox_goal_start, then cox_goal_wait until it needs the human or finishes. Show the user the plan and ask before cox_goal_approve, unless they said to approve it. Relay bot questions to the user and answer with cox_inbox_answer. Never allow a bot's tool call (cox_inbox_decide) unless the user says so. When done, show the report and ask whether to open a PR (cox_goal_ship).`;

const MAX_WAIT_S = 540;

const project = z.string().optional().describe('Saved Cox project <workspace>/<name>. Default: the repo Claude Code runs in.');
const id = z.string().describe('Goal id, e.g. G-3 (or just 3).');

/** The Claude Code tools: the same factory actions as `cox goal` and `cox inbox`. */
export function factoryTools(clientFor: (project?: string) => Promise<CoxClient>): HostToolDef[] {
  const detail = async (c: CoxClient, gid: string) => {
    const [g, tasks, budgets, inbox] = await Promise.all([findGoal(c, gid), c.get<Task[]>('/tasks'), c.get<BudgetSummary>('/budgets').catch(() => null), c.get<InboxView>('/inbox')]);
    const mine = inboxFor(inbox, gid);
    const waiting = mine.approvals.length || mine.questions.length || mine.goals.length ? `\n\nWaiting on the user:\n${inboxText(mine)}` : '';
    return `${goalDetail(g, tasks.filter((t) => t.goalId === gid), budgets?.goals[gid])}${waiting}\n\nOpen in Cox: ${c.webUrl(`/work/${gid}`)}`;
  };

  return [
    {
      name: 'cox_goal_start',
      description: 'Hand a piece of work to the Cox team of bots. They plan it, wait for approval, then build, test and verify it on their own branch. Returns the goal id; follow it with cox_goal_wait.',
      schema: {
        brief: z.string().describe('What to build or fix, with the context a teammate would need (where, why, acceptance).'),
        title: z.string().optional().describe('Short title. Default: the Planner names it.'),
        template: z.string().optional().describe('Goal template id (see cox_goal_templates), e.g. bug-fix.'),
        fields: z.record(z.string(), z.string()).optional().describe('Template fields, by field id.'),
        budget_usd: z.number().positive().optional().describe('Spend cap for this goal.'),
        project,
      },
      handler: async (a: { brief: string; title?: string; template?: string; fields?: Record<string, string>; budget_usd?: number; project?: string }) => {
        const c = await clientFor(a.project);
        const g = await c.post<Goal>('/goals', {
          brief: a.brief,
          ...(a.title ? { title: a.title } : {}),
          ...(a.template ? { templateId: a.template, fields: a.fields ?? {} } : {}),
          ...(a.budget_usd ? { budgetUsd: a.budget_usd } : {}),
        });
        return `Started ${g.id} in ${c.label}. The Planner is writing the plan.\nNext: cox_goal_wait with goal_id ${g.id}.\nOpen in Cox: ${c.webUrl(`/work/${g.id}`)}`;
      },
    },
    {
      name: 'cox_goal_wait',
      description: 'Wait for a goal to finish or need the user (plan to approve, a bot question, a tool approval, a pause). Returns the new state, recent bot activity and what is waiting. Call again to keep waiting.',
      schema: {
        goal_id: id,
        timeout_seconds: z.number().int().min(10).max(MAX_WAIT_S).optional().describe(`How long to wait at most (default 240, max ${MAX_WAIT_S}).`),
        approve_plan: z.boolean().optional().describe('Approve the plan automatically when it is ready. Only when the user said so.'),
        project,
      },
      handler: async (a: { goal_id: string; timeout_seconds?: number; approve_plan?: boolean; project?: string }) => {
        const c = await clientFor(a.project);
        const gid = goalId(a.goal_id);
        const lines: string[] = [];
        const out = await watchGoal(c, gid, { interactive: false, auto: !!a.approve_plan, timeoutMs: (a.timeout_seconds ?? 240) * 1000, log: (l) => lines.push(l) });
        const recent = lines.slice(-40).join('\n');
        const head =
          out.result === 'needs_you'
            ? `${gid} needs the user.`
            : out.result === 'timeout'
              ? `${gid} is still working (${out.goal.status}). Call cox_goal_wait again to keep waiting.`
              : `${gid} ${out.result}.`;
        return [head, recent && `\nRecent activity:\n${recent}`, `\n${await detail(c, gid)}`].filter(Boolean).join('\n');
      },
    },
    {
      name: 'cox_goal_status',
      description: "A goal's status, plan, tasks, spend, branch, PR, report, and anything waiting on the user.",
      schema: { goal_id: id, project },
      handler: async (a: { goal_id: string; project?: string }) => detail(await clientFor(a.project), goalId(a.goal_id)),
    },
    {
      name: 'cox_goal_list',
      description: 'All goals in the project: what needs the user, what is in progress, what finished.',
      schema: { all: z.boolean().optional().describe('Every finished goal, not only the latest.'), project },
      handler: async (a: { all?: boolean; project?: string }) => goalList(await (await clientFor(a.project)).get<Goal[]>('/goals'), { all: !!a.all }),
    },
    {
      name: 'cox_goal_approve',
      description: "Approve a goal's plan so the team starts building. Show the user the plan first and only approve when they agree.",
      schema: { goal_id: id, project },
      handler: async (a: { goal_id: string; project?: string }) => {
        const g = await (await clientFor(a.project)).post<Goal>(`/goals/${goalId(a.goal_id)}/approve`);
        return `Approved the plan of ${g.id}; the team is building. Follow it with cox_goal_wait.`;
      },
    },
    {
      name: 'cox_goal_feedback',
      description: 'Send the user feedback on a goal. Before the build it goes back to the Planner (re-plan); after the build it becomes a fix round for the Developer.',
      schema: {
        goal_id: id,
        feedback: z.string().describe('What should change.'),
        file: z.string().optional().describe('After the build: the file (path or path:line) the feedback is about.'),
        repo: z.string().optional().describe('Multi-repo projects: the repo the file is in.'),
        project,
      },
      handler: async (a: { goal_id: string; feedback: string; file?: string; repo?: string; project?: string }) => {
        const gid = goalId(a.goal_id);
        const { kind } = await sendFeedback(await clientFor(a.project), gid, a.feedback, { ...(a.file ? { file: a.file } : {}), ...(a.repo ? { repo: a.repo } : {}) });
        return kind === 'replan' ? `Sent ${gid} back to the Planner. Follow it with cox_goal_wait.` : `Sent a fix round to the Developer for ${gid}. Follow it with cox_goal_wait.`;
      },
    },
    {
      name: 'cox_goal_control',
      description: 'Pause, resume or cancel a goal.',
      schema: { goal_id: id, action: z.enum(['pause', 'resume', 'cancel']), project },
      handler: async (a: { goal_id: string; action: 'pause' | 'resume' | 'cancel'; project?: string }) => {
        const g = await (await clientFor(a.project)).post<Goal>(`/goals/${goalId(a.goal_id)}/${a.action}`);
        return `${g.id} is ${g.status}.`;
      },
    },
    {
      name: 'cox_goal_diff',
      description: 'Files a goal changed (+/- per file); full=true adds the diffs.',
      schema: { goal_id: id, full: z.boolean().optional(), repo: z.string().optional().describe('Multi-repo projects: which repo (default primary).'), project },
      handler: async (a: { goal_id: string; full?: boolean; repo?: string; project?: string }) => {
        const c = await (await clientFor(a.project)).get<GoalChanges>(`/goals/${goalId(a.goal_id)}/changes${a.repo ? `?repo=${encodeURIComponent(a.repo)}` : ''}`);
        return changesText(c, !!a.full);
      },
    },
    {
      name: 'cox_goal_ship',
      description: "Ship a finished goal: open a pull request (or a draft), or merge its branch into the user's current branch. Ask the user which first.",
      schema: { goal_id: id, mode: z.enum(['pr', 'draft', 'merge']), repo: z.string().optional().describe('Multi-repo projects: which repo (default primary).'), project },
      handler: async (a: { goal_id: string; mode: 'pr' | 'draft' | 'merge'; repo?: string; project?: string }) => {
        const gid = goalId(a.goal_id);
        const out = await ship(await clientFor(a.project), gid, a.mode, a.repo);
        return a.mode === 'merge' ? `Merged ${gid} into the current branch.` : out.url ? `Opened ${a.mode === 'draft' ? 'a draft ' : 'a '}PR: ${out.url}` : `Pushed ${gid}.`;
      },
    },
    {
      name: 'cox_goal_templates',
      description: 'Goal templates the project offers (bug fix, feature, implement a design…) and their fields.',
      schema: { project },
      handler: async (a: { project?: string }) => {
        const t = await (await clientFor(a.project)).get<GoalTemplateList>('/goal-templates');
        return t.templates.map((x) => `${x.id}: ${x.name}. ${x.description}${x.fields.length ? ` Fields: ${x.fields.map((f) => `${f.id}${f.required ? ' (required)' : ''}`).join(', ')}` : ''}`).join('\n');
      },
    },
    {
      name: 'cox_inbox',
      description: 'Everything waiting on the user across goals: plans to approve, bot questions, tool approvals, goals ready to ship.',
      schema: { project },
      handler: async (a: { project?: string }) => inboxText(await (await clientFor(a.project)).get<InboxView>('/inbox')),
    },
    {
      name: 'cox_inbox_answer',
      description: "Answer a bot's question with the user's answer.",
      schema: { question_id: z.string(), answer: z.string(), project },
      handler: async (a: { question_id: string; answer: string; project?: string }) => {
        await (await clientFor(a.project)).post(`/inbox/questions/${a.question_id}`, { answer: a.answer });
        return 'Answered; the bot carries on.';
      },
    },
    {
      name: 'cox_inbox_decide',
      description: 'Allow or deny a tool call a bot is waiting on. Only with the user’s explicit decision.',
      schema: { request_id: z.string(), allow: z.boolean(), always: z.boolean().optional().describe('Allow this kind of call for the rest of the session.'), project },
      handler: async (a: { request_id: string; allow: boolean; always?: boolean; project?: string }) => {
        await (await clientFor(a.project)).post(`/inbox/approvals/${a.request_id}`, { allow: a.allow, always: !!a.always });
        return a.allow ? 'Allowed.' : 'Denied.';
      },
    },
  ];
}

/**
 * `cox mcp`: the factory as an MCP server over stdio, for Claude Code (and any MCP client).
 * Talks to the project's Cox server, starting it in the background on first use.
 */
export async function serveMcp(opts: { project?: string } = {}): Promise<void> {
  // stdout carries the protocol: anything else printed goes to stderr.
  console.log = (...args: unknown[]) => console.error(...args);
  const clients = new Map<string, CoxClient>();
  const clientFor = async (p?: string) => {
    const key = p ?? opts.project ?? '';
    const cached = clients.get(key);
    if (cached && (await cached.get('/info').then(() => true, () => false))) return cached;
    const c = await CoxClient.connect({ ...(key ? { project: key } : {}), onStart: (t) => console.error(`[cox] starting Cox for ${t.ref ?? t.root}`) });
    clients.set(key, c);
    return c;
  };
  const tools = factoryTools(clientFor);
  const rl = readline.createInterface({ input: process.stdin });
  const write = (msg: unknown) => process.stdout.write(`${JSON.stringify(msg)}\n`);
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let req: JsonRpcRequest | JsonRpcRequest[];
    try {
      req = JSON.parse(line);
    } catch {
      return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    const one = (r: JsonRpcRequest) => handleMcpRequest(tools, r, MCP_SERVER_NAME, MCP_INSTRUCTIONS);
    void (Array.isArray(req) ? Promise.all(req.map(one)).then((rs) => rs.filter((r) => r !== null)) : one(req)).then((res) => {
      if (res !== null && !(Array.isArray(res) && !res.length)) write(res);
    });
  });
  await new Promise<void>((resolve) => rl.on('close', resolve));
}
