import fs from 'node:fs';
import type { Command } from 'commander';
import type { AuditEntry, AuditPage, BudgetSummary, GoalTimeline, Insights, LedgerEntry, ProofScenario, ProofView, SecurityFinding } from '../../shared/types/index.js';
import { goalId } from '../factory/client.js';
import { clip, common, connect, print, readStdin, run, table, type Common } from '../factory/kit.js';

/** Terminal parity for Security, Audit, Insights, Usage and Proof. */

// ---- helpers (shared with settings.ts) ----

/** `$1.23`, or a finer figure for tiny amounts. */
export const usd = (n: number | null | undefined): string => (n == null ? '–' : n > 0 && n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

/** 1234 → "1.2k", 2_500_000 → "2.5M". */
export const compact = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));

/** Milliseconds as "45s", "3m", "1h 20m". */
export function duration(ms: number | null | undefined): string {
  if (ms == null) return '–';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** "2026-12-04 09:30" from an ISO time. */
export const when = (iso: string | number): string => new Date(iso).toISOString().slice(0, 16).replace('T', ' ');

/**
 * `7d`, `24h`, `30m` (ago) or a date/time → ISO. Throws on anything else.
 * `now` is injectable for tests.
 */
export function sinceIso(input: string, now = Date.now()): string {
  const m = /^(\d+)\s*([mhdw])$/i.exec(input.trim());
  if (m) {
    const unit = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 }[m[2]!.toLowerCase() as 'm' | 'h' | 'd' | 'w'];
    return new Date(now - Number(m[1]) * unit).toISOString();
  }
  const t = Date.parse(input);
  if (Number.isNaN(t)) throw new Error(`Couldn't read "${input}" as a time. Use 7d, 24h, or a date like 2026-12-01.`);
  return new Date(t).toISOString();
}

/** Find one item by full id or a unique prefix (case-insensitive). */
export function byPrefix<T extends { id: string }>(items: T[], input: string, label: string): T {
  const s = input.trim().toLowerCase();
  const exact = items.find((i) => i.id.toLowerCase() === s);
  if (exact) return exact;
  const hits = items.filter((i) => i.id.toLowerCase().startsWith(s));
  if (hits.length === 1) return hits[0]!;
  if (hits.length > 1) throw new Error(`"${input}" matches ${hits.length} ${label}s (${hits.slice(0, 4).map((h) => h.id.slice(0, 10)).join(', ')}…). Use more characters.`);
  throw new Error(`No ${label} "${input}".`);
}

// ---- renderers (pure) ----

/** Findings as a table. */
export function findingsText(list: SecurityFinding[]): string {
  if (!list.length) return '  No findings.';
  const rows = list.map((f) => [f.id.slice(0, 8), f.severity, f.status, f.goalId ?? '–', f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : '–', clip(f.title, 60)]);
  return table(['ID', 'SEVERITY', 'STATUS', 'GOAL', 'WHERE', 'TITLE'], rows);
}

/** One finding in full. */
export function findingDetail(f: SecurityFinding): string {
  return [`${f.severity.toUpperCase()}  ${f.title}`, `  ${f.id}  ${f.status}  ${f.rule}`, f.file ? `  ${f.file}${f.line ? `:${f.line}` : ''}` : '', f.snippet ? `  ${clip(f.snippet, 100)}` : '', '', f.detail].filter((l, i) => l || i > 3).join('\n');
}

/** Audit entries as a table, newest first. */
export function auditText(page: AuditPage): string {
  if (!page.entries.length) return '  Nothing in the audit log for that.';
  const rows = page.entries.map((e: AuditEntry) => [when(e.ts), e.kind, e.decision ?? '', e.botId ?? e.actor.name, e.goalId ?? '', clip(e.summary, 70)]);
  return table(['WHEN', 'KIND', 'DECISION', 'WHO', 'GOAL', 'WHAT'], rows) + (page.more ? '\n\n  There are older entries: raise --limit.' : '');
}

/** Ledger rows (one per bot run) with a total. */
export function ledgerText(entries: LedgerEntry[]): string {
  if (!entries.length) return '  No runs in the ledger for that.';
  const rows = entries.map((e) => [when(e.ts), e.botId, e.goalId ?? '–', e.phase ?? '', `${e.provider ?? 'claude'}/${e.model}`, e.ok ? 'ok' : e.aborted ? 'stopped' : 'failed', duration(e.durationMs), usd(e.costUsd)]);
  const total = entries.reduce((s, e) => s + e.costUsd, 0);
  return `${table(['WHEN', 'BOT', 'GOAL', 'PHASE', 'MODEL', 'RESULT', 'TIME', 'COST'], rows)}\n\n  ${entries.length} runs, ${usd(total)} in total.`;
}

/** Insights summary for a period. */
export function insightsText(i: Insights): string {
  const out = [
    `  Last ${i.period} (since ${i.since.slice(0, 10)})`,
    `  Goals finished  ${i.goalsFinished}   failed ${i.goalsFailed}${i.finishedWithoutHelpPct == null ? '' : `   without help ${Math.round(i.finishedWithoutHelpPct)}%`}`,
    `  Spend           ${usd(i.spendUsd)}${i.spendPerGoal == null ? '' : `   per goal ${usd(i.spendPerGoal)}`}${i.dailyCapUsd ? `   daily cap ${usd(i.dailyCapUsd)}` : ''}`,
    `  Approval wait   ${duration(i.approvalWaitMedianMs)} (median)`,
    ...(i.prsOpened != null ? [`  Pull requests   ${i.prsOpened} opened, ${i.prsMerged ?? 0} merged`] : []),
  ];
  if (i.perBot.length) out.push('', table(['BOT', 'RUNS', 'SUCCESS', 'COST', 'AVG TIME'], i.perBot.map((b) => [b.botId, String(b.runs), `${Math.round(b.successRate * 100)}%`, usd(b.costUsd), duration(b.avgDurationMs)])));
  if (i.failureReasons.length) out.push('', '  Why runs fail', ...i.failureReasons.slice(0, 5).map((f) => `    ${String(f.count).padStart(3)}  ${clip(f.reason, 80)}`));
  if (i.skills.length) out.push('', table(['SKILL', 'RUNS', 'SUCCESS'], i.skills.slice(0, 8).map((s) => [s.skill, String(s.runs), `${Math.round(s.successRate * 100)}%`])));
  return out.join('\n');
}

/** A goal's timeline: lanes, then notable moments. */
export function timelineText(t: GoalTimeline): string {
  const rel = (ts: number) => `+${duration(ts - t.start)}`;
  const out = [`  ${t.goalId}: ${duration(t.end - t.start)}, ${usd(t.totalCostUsd)}`];
  for (const lane of t.lanes) {
    out.push('', `  ${lane.botId}`);
    for (const s of lane.segments) out.push(`    ${rel(s.start).padEnd(8)} ${duration(s.end - s.start).padEnd(7)} ${s.kind.padEnd(10)} ${clip(s.label, 50)}${s.costUsd ? `  ${usd(s.costUsd)}` : ''}`);
  }
  if (t.markers.length) out.push('', '  Moments', ...t.markers.map((m) => `    ${rel(m.ts).padEnd(8)} ${m.kind.padEnd(11)} ${clip(m.label, 60)}`));
  if (t.events.length) out.push('', '  Events', ...t.events.map((e) => `    ${rel(e.ts).padEnd(8)} ${e.kind.padEnd(14)} ${e.botId ?? ''} ${clip(e.text, 70)}`.trimEnd()));
  return out.join('\n');
}

/** Usage figures derived from the ledger. */
export interface UsageRollup {
  runs: number;
  costUsd: number;
  input: number;
  output: number;
  cacheRead: number;
  byProvider: Record<string, { runs: number; costUsd: number }>;
  byModel: Record<string, { runs: number; costUsd: number }>;
  byBot: Record<string, { runs: number; costUsd: number }>;
}

/** Roll ledger rows up by provider, model and bot. */
export function usageRollup(entries: LedgerEntry[]): UsageRollup {
  const r: UsageRollup = { runs: entries.length, costUsd: 0, input: 0, output: 0, cacheRead: 0, byProvider: {}, byModel: {}, byBot: {} };
  const add = (m: Record<string, { runs: number; costUsd: number }>, k: string, cost: number) => {
    const row = (m[k] ??= { runs: 0, costUsd: 0 });
    row.runs++;
    row.costUsd += cost;
  };
  for (const e of entries) {
    r.costUsd += e.costUsd;
    r.input += e.input;
    r.output += e.output;
    r.cacheRead += e.cacheRead;
    add(r.byProvider, e.provider ?? 'claude', e.costUsd);
    add(r.byModel, e.model, e.costUsd);
    add(r.byBot, e.botId, e.costUsd);
  }
  return r;
}

/** Usage: today's budget, then spend by provider, model and bot. */
export function usageText(r: UsageRollup, b: BudgetSummary | null, since: string): string {
  const out: string[] = [];
  if (b) out.push(`  Today  ${usd(b.spentToday)}${b.perDayUsd ? ` of ${usd(b.perDayUsd)} per day` : ' (no daily cap)'}${b.perGoalUsd ? `, ${usd(b.perGoalUsd)} per goal` : ''}`, '');
  out.push(`  Since ${since.slice(0, 10)}: ${r.runs} runs, ${usd(r.costUsd)}, ${compact(r.input)} in / ${compact(r.output)} out (${compact(r.cacheRead)} cached)`);
  const block = (title: string, m: Record<string, { runs: number; costUsd: number }>) => {
    const rows = Object.entries(m).sort((a, c) => c[1].costUsd - a[1].costUsd).map(([k, v]) => [k, String(v.runs), usd(v.costUsd)]);
    if (rows.length) out.push('', table([title, 'RUNS', 'COST'], rows));
  };
  block('PROVIDER', r.byProvider);
  block('MODEL', r.byModel);
  block('BOT', r.byBot);
  return out.join('\n');
}

/** A goal's proof report: status, scenarios and quality checks. */
export function proofText(v: ProofView): string {
  const r = v.report;
  const out: string[] = [];
  if (!r) out.push('  No proof recorded yet.');
  else {
    out.push(`  Proof: ${r.status} (round ${r.round}, ${when(r.finishedAt)})${r.reason ? ` - ${r.reason}` : ''}`);
    for (const s of r.scenarios) out.push(`    ${s.ok ? 'ok  ' : 'FAIL'} ${s.name}${s.error ? `: ${clip(s.error, 80)}` : ''}  (${s.frames.length} frames)`);
    for (const c of r.checks) out.push(`    ${c.status.padEnd(7)} ${c.label}: ${clip(c.summary, 80)}`);
  }
  if (v.running) out.push('  Recording now…');
  if (!v.availability.ok) out.push(`  Can't record here: ${v.availability.reason ?? 'no browser available'}`);
  if (v.scenarios.length) out.push('', '  Scenarios', ...v.scenarios.map((s) => `    ${s.name}: ${s.steps.length} steps${s.path ? ` from ${s.path}` : ''}`));
  return out.join('\n');
}

/** Validate scenarios read from a JSON file (an array, or `{ scenarios: [...] }`). */
export function parseScenarios(text: string): ProofScenario[] {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error('The scenarios file isn\'t valid JSON.');
  }
  const list = Array.isArray(v) ? v : (v as { scenarios?: unknown } | null)?.scenarios;
  if (!Array.isArray(list)) throw new Error('Expected a JSON array of scenarios, or { "scenarios": [...] }.');
  for (const s of list) {
    if (!s || typeof s !== 'object' || typeof (s as ProofScenario).name !== 'string' || !Array.isArray((s as ProofScenario).steps)) throw new Error('Each scenario needs a "name" and a "steps" array.');
  }
  return list as ProofScenario[];
}

// ---- commands ----

interface FindingFlags extends Common {
  severity?: string;
  status?: string;
  goal?: string;
}

/** `cox security`: findings, resolve, scan. */
export function registerSecurity(program: Command) {
  const sec = program.command('security').description('security findings: list, resolve, scan');
  common(sec.command('findings', { isDefault: true }).description('list findings').option('--severity <s>', 'critical, warning or info').option('--status <s>', 'open, approved, dismissed or fixed').option('--goal <id>', 'only this goal')).action(
    run(async (o: FindingFlags) => {
      const client = await connect(o);
      const q = new URLSearchParams();
      if (o.severity) q.set('severity', o.severity);
      if (o.status) q.set('status', o.status);
      if (o.goal) q.set('goalId', goalId(o.goal));
      const list = await client.get<SecurityFinding[]>(`/security/findings?${q}`);
      print(o, list, () => findingsText(list));
    }),
  );
  common(sec.command('show <id>').description('one finding in full')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const f = byPrefix(await client.get<SecurityFinding[]>('/security/findings'), id, 'finding');
      print(o, f, () => findingDetail(f));
    }),
  );
  common(sec.command('resolve <id>').description('accept the risk (approve) or mark a false positive (dismiss)').option('--dismiss', 'mark as a false positive instead of accepting the risk').option('--note <text>', 'why')).action(
    run(async (id: string, o: Common & { dismiss?: boolean; note?: string }) => {
      const client = await connect(o);
      const f = byPrefix(await client.get<SecurityFinding[]>('/security/findings'), id, 'finding');
      const status = o.dismiss ? 'dismissed' : 'approved';
      const out = await client.post<SecurityFinding>(`/security/findings/${encodeURIComponent(f.id)}/resolve`, { status, ...(o.note ? { note: o.note } : {}) });
      print(o, out, () => `  ${status === 'approved' ? 'Accepted' : 'Dismissed'} ${f.id.slice(0, 8)}: ${clip(f.title, 60)}`);
    }),
  );
  common(sec.command('scan').description('scan the repo (or a goal\'s changes) now').option('--goal <id>', 'refresh the risk review of one goal')).action(
    run(async (o: Common & { goal?: string }) => {
      const client = await connect(o);
      const list = await client.post<SecurityFinding[]>('/security/scan', o.goal ? { goalId: goalId(o.goal) } : {});
      print(o, list, () => findingsText(list));
    }),
  );
}

/** `cox audit`: the audit log. */
export function registerAudit(program: Command) {
  common(
    program
      .command('audit')
      .description('the audit log: commands, writes, approvals, pushes')
      .option('--limit <n>', 'how many entries', '50')
      .option('--bot <id>', 'only this bot')
      .option('--goal <id>', 'only this goal')
      .option('--kind <kind>', 'command, file_write, push, approval, security, settings…')
      .option('--search <text>', 'text in the summary')
      .option('--since <when>', 'only newer than 7d, 24h or a date'),
  ).action(
    run(async (o: Common & { limit: string; bot?: string; goal?: string; kind?: string; search?: string; since?: string }) => {
      const client = await connect(o);
      const q = new URLSearchParams({ limit: String(Number(o.limit) || 50) });
      if (o.bot) q.set('botId', o.bot);
      if (o.goal) q.set('goalId', goalId(o.goal));
      if (o.kind) q.set('kind', o.kind);
      if (o.search) q.set('q', o.search);
      const page = await client.get<AuditPage>(`/audit?${q}`);
      // The API pages backwards only; `since` trims the newest page client-side.
      if (o.since) {
        const from = sinceIso(o.since);
        page.entries = page.entries.filter((e) => e.ts >= from);
      }
      print(o, page, () => auditText(page));
    }),
  );
}

/** `cox ledger`: one row per bot run, with cost. */
export function registerLedger(program: Command) {
  common(program.command('ledger').description('the spend ledger: every bot run and what it cost').option('--bot <id>').option('--goal <id>').option('--since <when>', '7d, 24h or a date').option('--limit <n>', 'newest N rows', '50')).action(
    run(async (o: Common & { bot?: string; goal?: string; since?: string; limit: string }) => {
      const client = await connect(o);
      const q = new URLSearchParams();
      if (o.bot) q.set('botId', o.bot);
      if (o.goal) q.set('goalId', goalId(o.goal));
      if (o.since) q.set('since', sinceIso(o.since));
      const all = await client.get<LedgerEntry[]>(`/ledger?${q}`);
      const n = Number(o.limit) || 50;
      const entries = all.length > n ? all.slice(-n) : all;
      print(o, entries, () => ledgerText(entries));
    }),
  );
}

/** `cox insights`: team summary or one goal's timeline. */
export function registerInsights(program: Command) {
  common(program.command('insights').description('how the team is doing: goals, spend, failures; --goal shows one goal\'s timeline').option('--period <p>', '7d, 30d or 90d', '30d').option('--goal <id>', 'show this goal\'s timeline instead')).action(
    run(async (o: Common & { period: string; goal?: string }) => {
      const client = await connect(o);
      if (o.goal) {
        const t = await client.get<GoalTimeline>(`/goals/${encodeURIComponent(goalId(o.goal))}/timeline`);
        print(o, t, () => timelineText(t));
        return;
      }
      const i = await client.get<Insights>(`/insights?period=${encodeURIComponent(o.period)}`);
      print(o, i, () => insightsText(i));
    }),
  );
}

/** `cox usage`: spend and tokens, from the ledger and today's budget. */
export function registerUsage(program: Command) {
  common(program.command('usage').description('spend and tokens by provider, model and bot, plus today\'s budget').option('--since <when>', '7d, 24h or a date', '30d')).action(
    run(async (o: Common & { since: string }) => {
      const client = await connect(o);
      const since = sinceIso(o.since);
      const [entries, budget] = await Promise.all([client.get<LedgerEntry[]>(`/ledger?since=${encodeURIComponent(since)}`), client.get<BudgetSummary>('/budgets').catch(() => null)]);
      const rollup = usageRollup(entries);
      print(o, { since, ...rollup, budget }, () => usageText(rollup, budget, since));
    }),
  );
}

/** `cox proof <goal>`: show, run, override, scenarios set. */
export function registerProof(program: Command) {
  const proof = program.command('proof').description('proof of work for a goal: report, re-record, accept, edit scenarios');
  const path = (id: string) => `/goals/${encodeURIComponent(goalId(id))}`;
  common(proof.command('show <goal>', { isDefault: true }).description('the latest proof report')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const v = await client.get<ProofView>(`${path(id)}/proof`);
      print(o, v, () => proofText(v));
    }),
  );
  common(proof.command('run <goal>').description('record the proof again')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const g = await client.post(`${path(id)}/proof/run`);
      print(o, g, () => `  Recording proof again for ${goalId(id)}. Check it: cox proof show ${goalId(id)}`);
    }),
  );
  common(proof.command('override <goal>').description('accept failing quality checks and carry on')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const g = await client.post(`${path(id)}/proof/override`);
      print(o, g, () => `  Accepted the failing quality checks in ${goalId(id)}.`);
    }),
  );
  const sc = proof.command('scenarios').description('the proof scenarios');
  common(sc.command('set <goal> <file>').description('replace the scenarios from a JSON file ("-" reads stdin)')).action(
    run(async (id: string, file: string, o: Common) => {
      const text = file === '-' ? (await readStdin()) : fs.readFileSync(file, 'utf8');
      const scenarios = parseScenarios(text);
      const client = await connect(o);
      const out = await client.request<ProofScenario[]>('PUT', `${path(id)}/proof/scenarios`, { scenarios });
      print(o, out, () => `  Saved ${out.length} scenario${out.length === 1 ? '' : 's'} for ${goalId(id)}. Record them: cox proof run ${goalId(id)}`);
    }),
  );
}
