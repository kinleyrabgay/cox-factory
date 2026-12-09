import type { Command } from 'commander';
import { McpScope } from '../../shared/enums.js';
import type {
  AlertPrefs,
  CostEstimate,
  EvalRun,
  Experiment,
  ExperimentResult,
  GoalOutcome,
  IntegrationStatus,
  McpPreset,
  McpServerState,
  McpSnapshot,
  McpTransportConfig,
  ProviderModels,
  ProviderStatus,
  Suggestion,
} from '../../shared/types/index.js';
import { goalId } from '../factory/client.js';
import { clip, collectFor, common, connect, many, parseBool, parsePairs, print, readStdin, run, table, type Common } from '../factory/kit.js';
import { byPrefix, duration, usd, when } from './oversight.js';

/** Terminal parity for Settings, Integrations, Models, Alerts, Engine and MCP servers. */

// ---- renderers (pure) ----

/** Turn a nested object into sorted `a.b.c` → value pairs. Arrays stay whole. */
export function flatten(obj: unknown, prefix = ''): [string, unknown][] {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return prefix ? [[prefix, obj]] : [];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
}

const shown = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

/** Settings as `key = value` lines; keys you've overridden personally are marked. */
export function settingsText(settings: Record<string, unknown>): string {
  const { overrides, ...rest } = settings as { overrides?: string[] };
  const mine = new Set(Array.isArray(overrides) ? overrides : []);
  const lines = flatten(rest).map(([k, v]) => `  ${k} = ${shown(v)}${mine.has(k) ? '   (personal)' : ''}`);
  return lines.join('\n');
}

/** Config and project facts from /info. */
export function infoText(i: { root: string; name: string; branch?: string; provider?: string; model?: string; config?: unknown; sharing?: unknown }): string {
  const head = [`  ${i.name}  ${i.root}`, i.branch ? `  branch ${i.branch}` : '', i.sharing ? `  sharing ${shown(i.sharing)}` : ''].filter(Boolean);
  return [...head, '', ...flatten(i.config).map(([k, v]) => `  ${k} = ${shown(v)}`)].join('\n');
}

/** Which integrations are set (never their values). */
export function integrationsText(s: IntegrationStatus & Record<string, unknown>): string {
  return Object.entries(s)
    .map(([k, v]) => `  ${k.padEnd(10)} ${v === true ? 'set' : v === false ? 'not set' : shown(v)}`)
    .join('\n');
}

/** Models the current provider offers. */
export function modelsText(m: ProviderModels): string {
  if (!m.models.length) return `  ${m.provider} offers no model list.`;
  return `  Provider: ${m.provider}\n\n${table(['MODEL', 'EFFORT', 'ABOUT'], m.models.map((o) => [o.value + (o.resolvedModel ? ` (${o.resolvedModel})` : ''), o.efforts.join(',') || '–', clip(o.description || o.label, 60)]))}`;
}

/** Alert preferences. */
export function alertsText(a: AlertPrefs & Record<string, unknown>): string {
  const rows: [string, unknown][] = [
    ['system', a.system],
    ['sound', a.sound],
    ['soundName', a.soundName],
    ['voice', a.voice],
    ['onlyWhenAway', a.onlyWhenAway],
  ];
  return rows.map(([k, v]) => `  ${k.padEnd(13)} ${typeof v === 'boolean' ? (v ? 'on' : 'off') : shown(v)}`).join('\n');
}

/** Providers: installed, signed in, key stored. */
export function providersText(list: ProviderStatus[]): string {
  const rows = list.map((p) => [p.id, p.available ? 'yes' : 'no', p.auth, p.hasKey === undefined ? '–' : p.hasKey ? 'saved' : 'none', p.version ?? '', clip(p.available ? p.models.slice(0, 3).join(', ') : (p.hint ?? ''), 50)]);
  return table(['PROVIDER', 'INSTALLED', 'AUTH', 'KEY', 'VERSION', 'MODELS / HINT'], rows);
}

/** What a goal is likely to cost with the current routing. */
export function estimateText(e: CostEstimate): string {
  const rows = e.phases.map((p) => [p.phase, `${p.provider}/${p.model}`, usd(p.medianUsd), String(p.samples), p.basis]);
  return `  Likely cost of a goal: ${usd(e.totalUsd)} (from ${e.goals} finished goals)\n\n${table(['PHASE', 'ROUTE', 'MEDIAN', 'RUNS', 'BASIS'], rows)}`;
}

/** Outcome of finished goals: merged, reverted, rounds, cost. */
export function outcomesText(list: GoalOutcome[]): string {
  if (!list.length) return '  No outcomes yet. Try: cox engine outcomes --refresh';
  return table(['GOAL', 'STATUS', 'PR', 'ROUNDS', 'COST', 'CHECKED'], list.map((o) => [o.goalId, o.status, o.reverted ? 'reverted' : (o.prState ?? '–'), String(o.reviewRounds), usd(o.costUsd), when(o.checkedAt)]));
}

/** Experiments with their comparison. */
export function experimentsText(list: ExperimentResult[]): string {
  if (!list.length) return '  No experiments.';
  return list
    .map((r) => {
      const e = r.experiment;
      const head = `  ${e.id.slice(0, 8)}  ${e.name}  [${e.status}]  bot ${e.botId}${e.phase ? ` / ${e.phase}` : ''}`;
      const rows = r.variants.map((v) => [v.label, String(v.goals), v.successRate == null ? '–' : `${Math.round(v.successRate * 100)}%`, usd(v.avgCostUsd), r.winner === v.variantId ? 'winner' : '']);
      return `${head}\n${table(['VARIANT', 'GOALS', 'SUCCESS', 'AVG COST', ''], rows).replace(/^/gm, '    ')}\n    ${r.summary}`;
    })
    .join('\n\n');
}

/** Suggestions the engine has. */
export function suggestionsText(list: Suggestion[]): string {
  if (!list.length) return '  No suggestions right now.';
  return table(['ID', 'KIND', 'WHAT', 'WHY'], list.map((s) => [s.id.slice(0, 8), s.kind, clip(s.title, 40), clip(s.why, 60)]));
}

/** Replay evals. */
export function evalsText(list: EvalRun[]): string {
  if (!list.length) return '  No evals.';
  return table(['ID', 'GOAL', 'BOT', 'CHANGE', 'STATUS', 'COST'], list.map((e) => [e.id.slice(0, 8), e.goalId, e.botId, clip(e.variant.label, 30), e.status, usd(e.costUsd)]));
}

/** A server's transport in one line, without header or env values. */
export function transportLine(c: McpTransportConfig): string {
  if (c.type === 'stdio') return `${c.command}${c.args?.length ? ` ${c.args.join(' ')}` : ''}${c.env ? `  env: ${Object.keys(c.env).join(', ')}` : ''}`;
  if (c.type === 'claudeai-proxy') return `claude.ai connector ${c.id}`;
  return `${c.type} ${c.url}${c.headers ? `  headers: ${Object.keys(c.headers).join(', ')}` : ''}`;
}

const SECRET_REF = /^\$\{(secret|env):[^}]+\}$/;

/** Mask literal header/env values (references like ${secret:X} stay). For --json output. */
export function redactConfig(c: McpTransportConfig): McpTransportConfig {
  const mask = (m?: Record<string, string>) => (m ? Object.fromEntries(Object.entries(m).map(([k, v]) => [k, SECRET_REF.test(v) ? v : '***'])) : undefined);
  if (c.type === 'stdio') return { ...c, ...(c.env ? { env: mask(c.env)! } : {}) };
  if (c.type === 'http' || c.type === 'sse') return { ...c, ...(c.headers ? { headers: mask(c.headers)! } : {}) };
  return c;
}

/** MCP servers with status, tools, bots and what's missing. */
export function serversText(snap: McpSnapshot): string {
  const out: string[] = [];
  if (!snap.servers.length) out.push('  No MCP servers added. See: cox servers presets');
  else
    out.push(
      table(
        ['NAME', 'STATUS', 'SCOPE', 'TOOLS', 'BOTS', 'TRANSPORT'],
        snap.servers.map((s) => [s.name, s.enabled ? s.status : 'disabled', s.scope, String(s.tools.length), s.bots.join(','), clip(transportLine(s.config), 50)]),
      ),
    );
  for (const s of snap.servers) {
    if (s.missingSecrets.length) out.push('', `  ${s.name} needs: ${s.missingSecrets.join(', ')}  (cox servers secrets set ${s.name} <NAME>)`);
    if (s.error) out.push(`  ${s.name}: ${clip(s.error, 100)}`);
  }
  const avail = snap.available.filter((a) => !a.added);
  if (avail.length) out.push('', '  In Claude Code, not added yet (cox servers import <name>):', ...avail.map((a) => `    ${a.name}  ${a.source}  ${a.type}  ${a.toolCount} tools`));
  return out.join('\n');
}

/** Ready-made server presets. */
export function presetsText(list: McpPreset[]): string {
  return table(['PRESET', 'NEEDS', 'ABOUT'], list.map((p) => [p.id, p.secrets?.map((s) => s.name).join(', ') || '–', clip(p.description, 60)]));
}

/** Build an MCP transport from flags. */
export function transportFromFlags(o: { url?: string; type?: string; command?: string; arg?: string[]; env?: Record<string, string>; header?: Record<string, string> }): McpTransportConfig {
  if (o.command) return { type: 'stdio', command: o.command, ...(o.arg?.length ? { args: o.arg } : {}), ...(o.env ? { env: o.env } : {}) };
  if (o.url) {
    const type = o.type === 'sse' ? 'sse' : 'http';
    return { type, url: o.url, ...(o.header ? { headers: o.header } : {}) };
  }
  throw new Error('Give --url (a remote server), --command (a local one), or --preset.');
}

/** A secret value from stdin; refuses to read from an interactive terminal so nothing is echoed. */
export async function secretFromStdin(label: string): Promise<string> {
  if (process.stdin.isTTY) throw new Error(`Pipe the ${label} in so it isn't shown or kept in your shell history, e.g.  pbpaste | cox …`);
  const v = (await readStdin()).replace(/\r?\n$/, '');
  if (!v) throw new Error(`Nothing came in on stdin for the ${label}.`);
  return v;
}

/** Replace a lone "-" value with stdin (for webhook URLs and other secrets). */
export async function resolveStdinValues(patch: Record<string, unknown>, pairs: string[]): Promise<Record<string, unknown>> {
  const dashed = pairs.filter((p) => p.endsWith('=-'));
  if (dashed.length > 1) throw new Error('Only one value can come from stdin.');
  if (!dashed.length) return patch;
  const key = dashed[0]!.slice(0, -2);
  const value = await secretFromStdin(key);
  return parsePairs([...pairs.filter((p) => !p.endsWith('=-')), `${key}=${JSON.stringify(value)}`]);
}

// ---- commands ----

/** `cox settings`: show, set, reset-personal. */
export function registerSettings(program: Command) {
  const s = program.command('settings').description('team settings: budgets, security, models per phase…');
  common(s.command('show', { isDefault: true }).description('show every setting')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.get<Record<string, unknown>>('/settings');
      print(o, v, () => settingsText(v));
    }),
  );
  common(s.command('set <pairs...>').description('change settings, e.g. budgets.perDayUsd=20 security.blockOn=warning').option('--personal', 'only for you (not committed)')).action(
    run(async (pairs: string[], o: Common & { personal?: boolean }) => {
      const client = await connect(o);
      const v = await client.patch<Record<string, unknown>>(`/settings${o.personal ? '?scope=personal' : ''}`, parsePairs(pairs));
      print(o, v, () => `  Saved${o.personal ? ' for you only' : ' for the team'}.\n\n${settingsText(v)}`);
    }),
  );
  common(s.command('reset-personal <keys...>').description('drop your personal override so the team value applies again')).action(
    run(async (keys: string[], o: Common) => {
      const client = await connect(o);
      let v: Record<string, unknown> = {};
      for (const k of keys) v = await client.del<Record<string, unknown>>(`/settings/personal?key=${encodeURIComponent(k)}`);
      print(o, v, () => `  Reset ${keys.join(', ')}.`);
    }),
  );
}

/** `cox integrations`: which are set, and set them (values may come from stdin with `key=-`). */
export function registerIntegrations(program: Command) {
  const g = program.command('integrations').description('Slack, Teams, email and other integrations (secrets are write-only)');
  common(g.command('show', { isDefault: true }).description('which integrations are set')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.get<IntegrationStatus & Record<string, unknown>>('/integrations');
      print(o, v, () => integrationsText(v));
    }),
  );
  common(g.command('set <pairs...>').description('e.g. slackWebhook=- (value from stdin) or smtp.host=smtp.example.com. Empty value clears.')).action(
    run(async (pairs: string[], o: Common) => {
      const client = await connect(o);
      const patch = await resolveStdinValues(parsePairs(pairs), pairs);
      const v = await client.request<IntegrationStatus & Record<string, unknown>>('PUT', '/integrations', patch);
      print(o, v, () => `  Saved ${Object.keys(patch).join(', ')}.\n\n${integrationsText(v)}`);
    }),
  );
}

/** `cox models`, `cox info`, `cox config`. */
export function registerModels(program: Command) {
  common(program.command('models').description('models the current provider offers')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const m = await client.get<ProviderModels>('/models');
      print(o, m, () => modelsText(m));
    }),
  );
  common(program.command('info').description('project facts and personal config')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const i = await client.get<Parameters<typeof infoText>[0]>('/info');
      print(o, i, () => infoText(i));
    }),
  );
  const config = program.command('config').description('project config: provider, model, effort');
  common(config.command('show', { isDefault: true }).description('show the config')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const i = await client.get<Parameters<typeof infoText>[0]>('/info');
      print(o, i.config, () => infoText(i));
    }),
  );
  common(config.command('set <pairs...>').description('e.g. provider=claude model=sonnet').option('--team', 'write the committed config instead of your own')).action(
    run(async (pairs: string[], o: Common & { team?: boolean }) => {
      const client = await connect(o);
      const v = await client.patch<unknown>(`/config${o.team ? '?scope=team' : ''}`, parsePairs(pairs));
      print(o, v, () => `  Saved${o.team ? ' for the team' : ' for you only'}.\n\n${flatten(v).map(([k, x]) => `  ${k} = ${shown(x)}`).join('\n')}`);
    }),
  );
}

/** `cox alerts`: show, set, test. */
export function registerAlerts(program: Command) {
  const a = program.command('alerts').description('your alerts: OS notifications, sound, voice');
  common(a.command('show', { isDefault: true }).description('show your alert settings')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.get<AlertPrefs & Record<string, unknown>>('/alerts');
      print(o, v, () => alertsText(v));
    }),
  );
  common(a.command('set <pairs...>').description('e.g. system=on sound=off soundName=Ping voice=off onlyWhenAway=on')).action(
    run(async (pairs: string[], o: Common) => {
      const patch = parsePairs(pairs.map((p) => p.replace(/=(on|off|yes|no)$/i, (_m, w: string) => `=${parseBool(w)}`)));
      const client = await connect(o);
      const v = await client.request<AlertPrefs & Record<string, unknown>>('PUT', '/alerts', patch);
      print(o, v, () => alertsText(v));
    }),
  );
  common(a.command('test').description('send a test alert')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.post('/alerts/test');
      print(o, v ?? { ok: true }, () => '  Sent a test alert.');
    }),
  );
}

/** `cox engine`: providers, keys, estimate, outcomes, experiments, suggestions, evals. */
export function registerEngine(program: Command) {
  const e = program.command('engine').description('providers, cost estimate, outcomes, experiments, suggestions, evals');
  common(e.command('providers', { isDefault: true }).description('providers and whether they are ready')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.get<ProviderStatus[]>('/engine/providers');
      print(o, v, () => providersText(v));
    }),
  );
  const key = e.command('key').description('provider API keys (write-only)');
  common(key.command('set <provider>').description('save a key read from stdin, e.g. pbpaste | cox engine key set openai-compat')).action(
    run(async (provider: string, o: Common) => {
      const value = await secretFromStdin('API key');
      const client = await connect(o);
      await client.request('PUT', `/engine/providers/${encodeURIComponent(provider)}/key`, { key: value });
      print(o, { ok: true, provider }, () => `  Saved the key for ${provider}.`);
    }),
  );
  common(key.command('remove <provider>').description('remove the saved key')).action(
    run(async (provider: string, o: Common) => {
      const client = await connect(o);
      await client.request('PUT', `/engine/providers/${encodeURIComponent(provider)}/key`, { key: '' });
      print(o, { ok: true, provider }, () => `  Removed the key for ${provider}.`);
    }),
  );
  common(e.command('estimate').description('what a goal is likely to cost with the current routing')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.get<CostEstimate>('/engine/estimate');
      print(o, v, () => estimateText(v));
    }),
  );
  common(e.command('outcomes').description('what happened to finished goals (merged, reverted…)').option('--refresh', 'check GitHub and git again first')).action(
    run(async (o: Common & { refresh?: boolean }) => {
      const client = await connect(o);
      const v = o.refresh ? await client.post<GoalOutcome[]>('/engine/outcomes/refresh') : await client.get<GoalOutcome[]>('/engine/outcomes');
      print(o, v, () => outcomesText(v));
    }),
  );

  const x = e.command('experiments').description('A/B tests of skills or prompt changes on a bot');
  common(x.command('list', { isDefault: true }).description('experiments and how they compare')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.get<ExperimentResult[]>('/engine/experiments');
      print(o, v, () => experimentsText(v));
    }),
  );
  common(
    x
      .command('add <name>')
      .description('start an experiment on a bot')
      .requiredOption('--bot <id>', 'the bot to change')
      .option('--phase <phase>', 'only runs in this phase')
      .option('--label <text>', 'name of the changed variant')
      .option('--add-skill <skill>', 'give the bot this skill (repeatable)', many)
      .option('--remove-skill <skill>', 'take this skill away (repeatable)', many)
      .option('--prompt <text>', 'extra instructions for the bot'),
  ).action(
    run(async (name: string, o: Common & { bot: string; phase?: string; label?: string; addSkill?: string[]; removeSkill?: string[]; prompt?: string }) => {
      const client = await connect(o);
      const v = await client.post<Experiment>('/engine/experiments', {
        name,
        botId: o.bot,
        ...(o.phase ? { phase: o.phase } : {}),
        change: { label: o.label ?? name, addSkills: o.addSkill ?? [], removeSkills: o.removeSkill ?? [], promptAppend: o.prompt ?? '' },
      });
      print(o, v, () => `  Started "${v.name}" (${v.id.slice(0, 8)}) on ${v.botId}.`);
    }),
  );
  common(x.command('edit <id>').description('rename, stop or resume an experiment').option('--name <text>').option('--stop', 'stop it').option('--resume', 'run it again')).action(
    run(async (id: string, o: Common & { name?: string; stop?: boolean; resume?: boolean }) => {
      if (o.stop && o.resume) throw new Error('Use --stop or --resume, not both.');
      const client = await connect(o);
      const found = byPrefix((await client.get<ExperimentResult[]>('/engine/experiments')).map((r) => r.experiment), id, 'experiment');
      const v = await client.patch<Experiment>(`/engine/experiments/${encodeURIComponent(found.id)}`, { ...(o.name ? { name: o.name } : {}), ...(o.stop ? { status: 'stopped' } : o.resume ? { status: 'running' } : {}) });
      print(o, v, () => `  ${v.name}: ${v.status}.`);
    }),
  );
  common(x.command('remove <id>').description('delete an experiment')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const found = byPrefix((await client.get<ExperimentResult[]>('/engine/experiments')).map((r) => r.experiment), id, 'experiment');
      await client.del(`/engine/experiments/${encodeURIComponent(found.id)}`);
      print(o, { ok: true, id: found.id }, () => `  Deleted "${found.name}".`);
    }),
  );

  const sg = e.command('suggestions').description('changes the engine thinks would help');
  common(sg.command('list', { isDefault: true }).description('current suggestions')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.get<Suggestion[]>('/engine/suggestions');
      print(o, v, () => suggestionsText(v));
    }),
  );
  common(sg.command('apply <id>').description('apply a suggestion').option('--experiment', 'try it as an experiment first')).action(
    run(async (id: string, o: Common & { experiment?: boolean }) => {
      const client = await connect(o);
      const s = byPrefix(await client.get<Suggestion[]>('/engine/suggestions'), id, 'suggestion');
      const v = await client.post<{ applied: string }>(`/engine/suggestions/${encodeURIComponent(s.id)}/apply`, { mode: o.experiment ? 'experiment' : 'apply' });
      print(o, v, () => `  Applied: ${v.applied}`);
    }),
  );
  common(sg.command('dismiss <id>').description('hide a suggestion')).action(
    run(async (id: string, o: Common) => {
      const client = await connect(o);
      const s = byPrefix(await client.get<Suggestion[]>('/engine/suggestions'), id, 'suggestion');
      const v = await client.post(`/engine/suggestions/${encodeURIComponent(s.id)}/dismiss`);
      print(o, v ?? { ok: true }, () => `  Dismissed "${clip(s.title, 50)}".`);
    }),
  );

  const ev = e.command('evals').description('replay a past goal\'s plan with a change, side by side');
  common(ev.command('list', { isDefault: true }).description('evals so far').option('--show <id>', 'print one eval\'s original and new plan')).action(
    run(async (o: Common & { show?: string }) => {
      const client = await connect(o);
      const v = await client.get<EvalRun[]>('/engine/evals');
      if (o.show) {
        const one = byPrefix(v, o.show, 'eval');
        print(o, one, () => `  ${one.goalId} ${one.goalTitle}: ${one.status}\n\n--- original ---\n${one.original}\n\n--- with "${one.variant.label}" (${one.provider}/${one.model}, ${usd(one.costUsd)}${one.finishedAt ? `, ${duration(Date.parse(one.finishedAt) - Date.parse(one.startedAt))}` : ''}) ---\n${one.output || one.error || '(running)'}`);
        return;
      }
      print(o, v, () => evalsText(v));
    }),
  );
  common(
    ev
      .command('run <goal>')
      .description('re-run a goal\'s plan with a change')
      .option('--bot <id>', 'the bot to change (default: the planner)')
      .option('--label <text>', 'name of the change')
      .option('--add-skill <skill>', 'repeatable', many)
      .option('--remove-skill <skill>', 'repeatable', many)
      .option('--prompt <text>', 'extra instructions'),
  ).action(
    run(async (goal: string, o: Common & { bot?: string; label?: string; addSkill?: string[]; removeSkill?: string[]; prompt?: string }) => {
      const client = await connect(o);
      const v = await client.post<EvalRun>('/engine/evals', {
        goalId: goalId(goal),
        ...(o.bot ? { botId: o.bot } : {}),
        variant: { label: o.label ?? 'cli change', addSkills: o.addSkill ?? [], removeSkills: o.removeSkill ?? [], promptAppend: o.prompt ?? '' },
      });
      print(o, v, () => `  Started eval ${v.id.slice(0, 8)} on ${v.goalId}. See it: cox engine evals --show ${v.id.slice(0, 8)}`);
    }),
  );
}

interface ServerFlags extends Common {
  url?: string;
  type?: string;
  command?: string;
  arg?: string[];
  env?: Record<string, string>;
  header?: Record<string, string>;
  scope?: string;
  bot?: string[];
  description?: string;
  preset?: string;
}

const scopeOf = (v?: string) => {
  if (v && v !== McpScope.Team && v !== McpScope.Personal) throw new Error('--scope is team or personal.');
  return v;
};

/** `cox servers`: manage the external MCP servers bots can use. */
export function registerServers(program: Command) {
  const s = program.command('servers').description('external MCP servers your bots can use (Sentry, Linear…)');
  const snapshot = (c: Awaited<ReturnType<typeof connect>>) => c.get<McpSnapshot>('/mcp');
  const find = (snap: McpSnapshot, name: string): McpServerState => {
    const hit = snap.servers.find((x) => x.name === name) ?? snap.servers.find((x) => x.name.toLowerCase().startsWith(name.toLowerCase()));
    if (!hit) throw new Error(`No MCP server "${name}". See: cox servers list`);
    return hit;
  };
  common(s.command('list', { isDefault: true }).description('servers, their status and tools')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const snap = await snapshot(client);
      const safe = { ...snap, servers: snap.servers.map((x) => ({ ...x, config: redactConfig(x.config) })) };
      print(o, safe, () => serversText(snap));
    }),
  );
  common(s.command('presets').description('ready-made servers you can add with --preset')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const v = await client.get<McpPreset[]>('/mcp/presets');
      print(o, v, () => presetsText(v));
    }),
  );
  common(
    s
      .command('add <name>')
      .description('add a server: --preset sentry, --url https://…, or --command npx --arg …')
      .option('--preset <id>', 'start from a preset (cox servers presets)')
      .option('--url <url>', 'remote server URL')
      .option('--type <type>', 'http (default) or sse')
      .option('--command <cmd>', 'a local server to run')
      .option('--arg <arg>', 'argument for --command (repeatable)', many)
      .option('--env <k=v>', 'environment for --command, e.g. TOKEN=${secret:TOKEN} (repeatable)', collectFor('--env'))
      .option('--header <k=v>', 'header for --url, e.g. Authorization="Bearer ${secret:TOKEN}" (repeatable)', collectFor('--header'))
      .option('--scope <scope>', 'team (committed) or personal (default)')
      .option('--bot <id>', 'give it only to this bot (repeatable; default: all)', many)
      .option('--description <text>'),
  ).action(
    run(async (name: string, o: ServerFlags) => {
      const client = await connect(o);
      let config: McpTransportConfig;
      let description = o.description;
      if (o.preset) {
        const p = (await client.get<McpPreset[]>('/mcp/presets')).find((x) => x.id === o.preset);
        if (!p) throw new Error(`No preset "${o.preset}". See: cox servers presets`);
        config = p.config;
        description ??= p.description;
      } else config = transportFromFlags(o);
      const entry = await client.post<McpServerState>('/mcp/servers', { name, config, ...(scopeOf(o.scope) ? { scope: o.scope } : {}), ...(o.bot?.length ? { bots: o.bot } : {}), ...(description ? { description } : {}), ...(o.preset ? { preset: o.preset } : {}) });
      print(o, { ...entry, config: redactConfig(entry.config) }, () => `  Added ${entry.name}. Refresh its status: cox servers refresh`);
    }),
  );
  common(s.command('import <name>').description('add a server you already set up in Claude Code')).action(
    run(async (name: string, o: Common) => {
      const client = await connect(o);
      const entry = await client.post<McpServerState>('/mcp/import', { name });
      print(o, { ...entry, config: redactConfig(entry.config) }, () => `  Added ${entry.name} from Claude Code.`);
    }),
  );
  common(s.command('edit <name>').description('enable, disable, change which bots get it, or move scope').option('--enable').option('--disable').option('--bot <id>', 'bots that get it (repeatable; "*" for all)', many).option('--scope <scope>', 'team or personal')).action(
    run(async (name: string, o: Common & { enable?: boolean; disable?: boolean; bot?: string[]; scope?: string }) => {
      if (o.enable && o.disable) throw new Error('Use --enable or --disable, not both.');
      const client = await connect(o);
      const srv = find(await snapshot(client), name);
      const entry = await client.patch<McpServerState>(`/mcp/servers/${encodeURIComponent(srv.name)}`, { ...(o.enable ? { enabled: true } : o.disable ? { enabled: false } : {}), ...(o.bot?.length ? { bots: o.bot } : {}), ...(scopeOf(o.scope) ? { scope: o.scope } : {}) });
      print(o, { ...entry, config: redactConfig(entry.config) }, () => `  Updated ${entry.name}.`);
    }),
  );
  common(s.command('remove <name>').description('remove a server')).action(
    run(async (name: string, o: Common) => {
      const client = await connect(o);
      const srv = find(await snapshot(client), name);
      await client.del(`/mcp/servers/${encodeURIComponent(srv.name)}`);
      print(o, { ok: true, name: srv.name }, () => `  Removed ${srv.name}.`);
    }),
  );
  const sec = s.command('secrets').description('secrets a server references as ${secret:NAME} (write-only)');
  common(sec.command('set <name> <secret>').description('save one secret, value read from stdin, e.g. pbpaste | cox servers secrets set sentry SENTRY_TOKEN')).action(
    run(async (name: string, secret: string, o: Common) => {
      const value = await secretFromStdin(secret);
      const client = await connect(o);
      const srv = find(await snapshot(client), name);
      await client.request('PUT', `/mcp/servers/${encodeURIComponent(srv.name)}/secrets`, { [secret]: value });
      print(o, { ok: true, name: srv.name, secret }, () => `  Saved ${secret} for ${srv.name}.`);
    }),
  );
  common(s.command('sign-in <name>').description('sign in to a server that wants OAuth (opens your browser)')).action(
    run(async (name: string, o: Common) => {
      const client = await connect(o);
      const srv = find(await snapshot(client), name);
      const v = await client.post<{ connected: boolean; url?: string; external?: boolean }>(`/mcp/servers/${encodeURIComponent(srv.name)}/sign-in`);
      print(o, v, () => (v.connected ? `  ${srv.name} is connected.` : `  Finish signing in at: ${v.url}`));
    }),
  );
  common(s.command('refresh').description('check every server again')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const snap = await client.post<McpSnapshot>('/mcp/refresh');
      print(o, { ...snap, servers: snap.servers.map((x) => ({ ...x, config: redactConfig(x.config) })) }, () => serversText(snap));
    }),
  );
}
