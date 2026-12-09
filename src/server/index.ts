import { factoryGuard } from './safety/factory-guard.js';
import { factoryEnabled } from './workflow/factory.js';
import { syncFactorySkills } from '../core/blueprint/factory-skills.js';
import fs from 'node:fs';
import { readJson } from '../core/fs/json.js';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { BIND_HOST, PUBLIC_HOST, TOKEN_QUERY } from '../shared/constants.js';
import { Project } from '../core/project.js';
import { PermissionGate } from './agents/permission-gate.js';
import { SessionStore } from './agents/session-store.js';
import { Team } from './agents/team.js';
import { BotQueues } from './agents/bot-queue.js';
import { createApp } from './http/app.js';
import { createSessionToken } from './http/auth.js';
import { PreviewService } from './preview/preview.service.js';
import { createProvider, ProviderPool } from './providers/registry.js';
import { HostToolBridge } from './providers/host-bridge.js';
import { EngineService } from './engine/engine.service.js';
import { Hub } from './realtime/hub.js';
import { createClientMessageRouter } from './realtime/ws.handler.js';
import { AccountMonitor } from './services/account-monitor.js';
import { ModelCatalog } from './services/model-catalog.js';
import { NotificationService } from './services/notification.service.js';
import { AlertService } from './services/alerts/alert.service.js';
import { createAlertChannel } from './services/alerts/channels.js';
import { loadBlueprint } from '../core/blueprint/blueprint.js';
import { AsanaService, ASANA_TOKEN_SECRET } from './ba/asana.service.js';
import { asanaTools } from './agents/tools/asana.tools.js';
import { WikiService } from './ba/wiki.service.js';
import { ChatHistoryService, restoreChats } from './ba/chat-history.service.js';
import { wikiTools } from './agents/tools/wiki.tools.js';
import { CapacityService } from './ba/capacity.service.js';
import { capacityTools } from './agents/tools/capacity.tools.js';
import { linksOf } from '../core/ba/projects.js';
import type { BaToolHolder } from './agents/tools/board.tools.js';
import { GithubBoardEditor } from './integrations/github/board-editor.js';
import { GhCliClient } from './integrations/github/gh-client.js';
import { GithubProjectService } from './integrations/github/github-project.service.js';
import { HandoffService } from './integrations/github/handoff.service.js';
import { pushBoard, pushProjectState, watchProject } from './watch/project-watcher.js';
import { GoalRunner, worktreeHome } from './workflow/goal-runner.js';
import { gitUser } from '../core/git.js';
import { AuditService, humanAudit } from './services/audit.service.js';
import { LedgerService } from './services/ledger.service.js';
import { SecretsStore } from './services/secrets.store.js';
import { FindingsStore } from './security/findings.store.js';
import { DependencyGuard } from './security/dependency/dependency-guard.js';
import { CliGitReader } from './security/git.js';
import { SecurityService } from './security/security.service.js';
import { UploadStore } from './services/upload.store.js';
import { McpRepository } from '../core/repositories/mcp.repository.js';
import { McpService } from './services/mcp/mcp.service.js';
import { McpScope } from '../shared/enums.js';
import { SentryService } from './integrations/sentry/sentry.service.js';
import { RemoteService } from './remote/remote.service.js';
import { InboxService } from './inbox/inbox.service.js';
import { startCloudflared } from './remote/tunnel.js';
import { RoomService, roomSecret } from './room/room.service.js';
import { memberLabel, parseUser } from './room/principal.js';
import { AgentEventType } from '../shared/enums.js';
import { handoffSentry } from './integrations/sentry/sentry-handoff.js';
import { AutomationRepository, parseOwner } from '../core/repositories/automation.repository.js';
import { AutomationService } from './automation/automation.service.js';
import { launchProject, liveUrl } from './workspaces/launcher.js';
import { backgroundStatus, clearSession, installBackground, uninstallBackground, writeSession } from './runner/background.js';
import { composeBrief } from '../core/repositories/goal-template.repository.js';
import { ActorType, BotStatus, AuditKind, NotificationKind, PermissionMode, StateType } from '../shared/enums.js';
import { ContextService } from './context/context.service.js';
import { ProofService } from './proof/proof.service.js';
import { TrackerService } from './integrations/issues/tracker.service.js';
import { IssueSources } from './integrations/issues/issue-source.js';
import { githubSource, sentrySource } from './integrations/issues/adapters.js';
import { GoalWatch, startedBuilding } from './intake/goal-watch.js';
import { IntakeService } from './intake/intake.service.js';
import { TeamsService } from './intake/teams/teams.service.js';
import { PrReviewService } from './review/pr-review.service.js';
import { analystGuard, ANALYST_WRITABLE, BA_PROJECT_WRITABLE } from './safety/analyst-guard.js';
import { RequirementsService } from './requirements/requirements.service.js';
import { isBaRole } from './workflow/roles.js';
import { AUTOPILOT_TEMPLATE, AutopilotService, type AutopilotGoals } from './autopilot/autopilot.service.js';
import { designReference, FIGMA_TOKEN_SECRET } from './autopilot/design.js';
import { loadProject, ProjectRegistry } from '../core/workspaces/index.js';
import { WorkspaceService } from './workspaces/workspace.service.js';
import { GoalRepos } from './workspaces/goal-repos.js';

export interface StartOptions {
  root: string;
  port: number;
  provider: string;
  model?: string;
  /** Saved project to open, `<workspace>/<name>` or a unique bare name (its primary repo must be `root`). */
  project?: string;
}

export interface RunningServer {
  url: string;
  close: () => Promise<void>;
}

/** Composition root: wires the project, realtime hub, agents, previews and HTTP app together. */
export async function startServer(opts: StartOptions): Promise<RunningServer> {
  const project = new Project(opts.root);
  // cox-factory skills: add new ones, update ones you haven't edited, give bots their role's skills once.
  if (factoryEnabled() && project.exists()) {
    try {
      const fx = syncFactorySkills(project);
      if (fx.added.length || fx.updated.length || fx.assigned.length) console.log(`[cox] factory skills: ${[fx.added.length && `${fx.added.length} added`, fx.updated.length && `${fx.updated.length} updated`, fx.assigned.length && `${fx.assigned.length} assigned`].filter(Boolean).join(', ')}`);
    } catch (err) {
      console.warn('[cox] factory skills:', (err as Error).message);
    }
  }
  // Secrets are read lazily (the store is created below); providers only need them at run time.
  let secretsRef: { providerKey: (id: string) => string | undefined } | null = null;
  const hostBridge = new HostToolBridge(() => `http://${BIND_HOST}:${opts.port}`);
  const providerDeps = { engine: () => project.settings.get().engine, secret: (id: string) => secretsRef?.providerKey(id), bridge: hostBridge };
  const provider = createProvider(opts.provider, providerDeps);
  const providers = new ProviderPool(provider, providerDeps);
  // A plain folder is a one-repo registry; a saved project adds its other repos (each keeps its own .cox/).
  const registry = opts.project ? ProjectRegistry.fromProject(loadProject(opts.project), project) : ProjectRegistry.single(project);
  const config = project.config.get();
  if (opts.model || opts.provider !== config.provider) {
    project.config.update({ provider: provider.id as typeof config.provider, ...(opts.model ? { model: opts.model } : {}) });
  }

  const hub = new Hub(project.paths.runs);
  const previews = new PreviewService(hub);
  const audit = new AuditService(project.paths.auditFile, project.settings.get().audit.retentionDays);
  /** This machine's user (the team room owner). */
  const ownerName = () => gitUser(project.root);
  /** Who is acting: a team room member during their requests, otherwise the owner. */
  const humanName = () => memberLabel() ?? ownerName();
  const ledger = new LedgerService(project.paths.ledgerFile);
  const secrets = new SecretsStore(project.paths.secretsFile);
  secretsRef = secrets;
  // COX_PERMISSION_MODE (ask-all | ask-writes | auto) overrides the config for this run, e.g. in CI.
  const envMode = Object.values(PermissionMode).find((m) => m === process.env.COX_PERMISSION_MODE);
  if (process.env.COX_PERMISSION_MODE && !envMode) console.warn(`[cox] Ignoring COX_PERMISSION_MODE=${process.env.COX_PERMISSION_MODE}; use ${Object.values(PermissionMode).join(', ')}.`);
  const permissions = new PermissionGate(hub, () => (envMode ? { ...project.config.get(), permissionMode: envMode } : project.config.get()), project.root, {
    record: (e) => audit.record(e),
    humanName,
  });
  // cox-factory guard: the same rules as the Claude Code hook, checked in the folder the bot works in.
  permissions.useFactoryGuard((botId, tool, input) => {
    const wt = project.goals.get(hub.contextOf(botId)?.goalId ?? '')?.worktree;
    const cwd = wt && fs.existsSync(wt.path) ? wt.path : project.root;
    // Business analysts and story reviewers never develop: enforced even with the factory layer off.
    // In a business-analysis project they also keep the product notes and the wiki.
    const bot = project.bots.get(botId);
    const writable = project.mode() === 'ba' ? BA_PROJECT_WRITABLE : ANALYST_WRITABLE;
    const ba = bot && isBaRole(bot) ? analystGuard(tool, input, [cwd, project.root], writable) : null;
    if (ba) return ba;
    if (!factoryEnabled()) return null;
    return factoryGuard(tool, input, cwd, project.root);
  });
  const sessions = new SessionStore(project.paths.sessionsFile);
  const notifications = new NotificationService(hub, project.paths.inboxFile);
  const findings = new FindingsStore({ file: project.paths.securityFile, hub, audit: (e) => audit.record(e) });
  const security = new SecurityService({
    git: new CliGitReader(project.root),
    guard: new DependencyGuard({ cwd: project.root }),
    findings,
    settings: () => project.settings.get(),
    notifications,
    goalBase: (id) => project.goals.get(id)?.baseRef,
    // A goal's own folder (worktree): its diffs and publish gates are read there.
    goalCwd: (id) => {
      const wt = project.goals.get(id)?.worktree;
      return wt && fs.existsSync(wt.path) ? wt.path : undefined;
    },
    gitFor: (cwd) => new CliGitReader(cwd),
    // Workspaces: the goal's parts in the other repos are scanned, scored and gated too.
    goalRepos: (id) => {
      const goal = project.goals.get(id);
      if (!goal?.repos || !registry.isWorkspace) return [];
      return Object.entries(goal.repos)
        .filter(([repo]) => registry.has(repo) && repo !== registry.primaryId)
        .map(([repo, st]) => ({ repo, cwd: goalRepos.cwd(goal, repo), ...(st.baseRef ? { base: st.baseRef } : {}) }));
    },
  });
  permissions.useSecurity({
    check: (botId, command, goalId) => security.gate(command, { botId, ...(goalId ? { goalId } : {}) }),
    approve: (ids, actor) => security.approveHeld(ids, actor),
    deniedMessage: (f) => SecurityService.deniedMessage(f),
  });
  const mcp = new McpService({
    repo: new McpRepository({ [McpScope.Team]: project.paths.mcpFile, [McpScope.Personal]: project.paths.mcpLocalFile }),
    secrets,
    hub,
    cwd: project.root,
    bots: () => project.bots.list(),
    repoServers: () =>
      registry
        .list()
        .filter((r) => !r.primary)
        .map((r) => ({
          repo: r.id,
          servers: new McpRepository({ [McpScope.Team]: path.join(r.root, '.cox', 'mcp.json'), [McpScope.Personal]: path.join(r.root, '.cox', 'runs', '.none.json') })
            .list()
            .filter((e) => e.scope === McpScope.Team),
        })),
  });
  permissions.useMcp(mcp);
  // Goal-level events (status moved, PR opened) for integrations that report outside Cox.
  const goalWatch = new GoalWatch();
  const boardChanged = () => {
    pushBoard(project, hub);
    goalWatch.check(project.goals.list());
  };
  const uploads = new UploadStore(project.paths.uploads, project.root);
  uploads.prune();
  const context = new ContextService({
    root: project.root,
    hub,
    user: humanName,
    settings: () => project.settings.get(),
    record: (row) => ledger.record(row),
    dayRemaining: () => {
      const cap = project.settings.get().budgets.perDayUsd;
      return cap === null ? undefined : cap - ledger.spentToday();
    },
  });
  const workspace = new WorkspaceService({
    registry,
    primaryContext: context,
    // The workspace's settings and budget (the primary repo's) apply to every repo's map.
    makeContext: (repo) =>
      new ContextService({
        root: repo.root,
        hub: { state: (m) => hub.state(m.type === StateType.Context ? { ...m, repo: repo.id } : m) },
        settings: () => project.settings.get(),
        record: (row) => ledger.record(row),
        dayRemaining: () => {
          const cap = project.settings.get().budgets.perDayUsd;
          return cap === null ? undefined : cap - ledger.spentToday();
        },
      }),
    // Home: which other projects run, and opening one (starts its server in the background).
    liveUrl,
    launch: (ref, root) => launchProject(ref, root),
  });
  const goalRepos = new GoalRepos({
    registry,
    update: (id, repos) => {
      const goal = project.goals.update(id, { repos });
      boardChanged();
      return goal;
    },
    worktreesEnabled: () => project.settings.get().worktrees.enabled,
    appOf: (repo) => workspace.appOf(repo),
  });
  const proof = new ProofService({
    root: project.root,
    runsDir: project.paths.runs,
    settings: () => project.settings.get(),
    scratchDir: path.join(worktreeHome(project.root), '.proof'),
    designReference: (goal, dir) => designReference(goal.design!, dir, { uploadPath: (id) => uploads.get(id)?.path, figmaToken: () => secrets.mcpSecret(FIGMA_TOKEN_SECRET) }),
  });
  // Incident autopilot: the runner and Sentry are created below; it only uses them once a goal runs.
  const autopilotGoals = (): AutopilotGoals => ({
    list: () => goals.list(),
    get: (id) => project.goals.get(id),
    start: (brief, title, sources, t) => goals.start(brief, title, sources, undefined, [], t ? { template: { id: t.id, name: t.name }, guidance: t.guidance } : {}),
    update: (id, patch) => project.goals.update(id, patch),
    changedFiles: async (id) => (await goals.changes(id)).files.map((f) => f.path),
    cwdOf: (goal) => goals.cwdOf(goal),
    openPr: (id) => goals.openPr(id, {}),
    isRunning: (id) => goals.isRunning(id),
    repoTarget: (goal, repo) => {
      if (!registry.isWorkspace || !registry.has(repo) || repo === registry.primaryId) return null;
      return { root: registry.root(repo), head: goalRepos.cwd(goal, repo), ...(goal.repos?.[repo]?.baseRef ? { baseRef: goal.repos[repo].baseRef } : {}) };
    },
    spansRepos: (goal) => registry.isWorkspace && goalRepos.spans(goal, project.tasks.list().filter((t) => t.goalId === goal.id)).length > 0,
  });
  const autopilot = new AutopilotService({
    root: project.root,
    goals: autopilotGoals,
    detail: (id) => sentry.detail(id),
    template: () => project.goalTemplates.get(AUTOPILOT_TEMPLATE),
    bots: () => project.bots.list(),
    settings: () => project.settings.get(),
    notify: (n) => void notifications.create(n),
    audit: (e) => audit.record(e),
    guard: (text, source) => security.guardUntrusted(text, source, {}),
    impact: (files) => context.reader.impactSet(files).modules.length,
    scratchDir: path.join(worktreeHome(project.root), '.autopilot'),
  });
  const engine = new EngineService({ project, ledger, secrets, providers, scratchDir: path.join(worktreeHome(project.root), '.evals') });
  const queue = new BotQueues(path.join(project.paths.runs, 'queue.json'));
  queue.onChange((botId, q) => hub.queue(botId, q));
  hub.useQueues(() => queue.all());
  // BA integrations reach the BA bots through this holder; each is set once it's built below.
  const boardTools: BaToolHolder = {};
  const team = new Team({ project, hub, provider, previews, permissions, sessions, notifications, boardChanged, ledger, security, uploads, mcp, context, autopilot, providers, experiments: engine.experiments, workspace, queue, ba: boardTools });
  const goals = new GoalRunner({
    project,
    team,
    hub,
    notifications,
    boardChanged,
    security,
    uploads,
    ledger,
    audit: (e) => audit.record(e),
    humanName,
    onDone: (goal, files) => void context.onGoalDone(goal, files),
    proof,
    autopilot,
    repos: goalRepos,
    onRepoDone: (repo, goal, files) => workspace.onGoalDone(repo, goal, files),
  });
  goals.recoverOnStartup();
  const ghClient = new GhCliClient();
  const github = new GithubProjectService(ghClient, {
    projectFile: project.paths.githubProjectFile,
    itemsCache: project.paths.githubItemsCache,
  });
  const githubEditor = new GithubBoardEditor(ghClient, github);
  boardTools.editor = githubEditor;
  boardTools.github = github;
  const capacity = new CapacityService({
    gh: ghClient,
    board: github,
    repos: () => linksOf(project).filter((l) => l.kind === 'github-repo').map((l) => l.url.replace('https://github.com/', '')),
    cacheFile: path.join(project.paths.runs, 'capacity.json'),
  });
  (boardTools.more ??= []).push(() => capacityTools(capacity));
  const wiki = new WikiService({
    urls: () => linksOf(project).filter((l) => l.kind === 'github-wiki').map((l) => l.url),
    dir: path.join(project.paths.runs, 'wiki'),
  });
  boardTools.more.push((botId) => wikiTools(wiki, (summary) => boardTools.audit?.(botId, summary)));
  const chats = new ChatHistoryService({
    dir: project.paths.runs,
    currentStem: () => hub.logStem,
    dropLive: (match) => hub.dropEvents(match),
    resetBot: (botId) => team.resetSession(botId),
    busy: (botId) => ([BotStatus.Thinking, BotStatus.Working, BotStatus.Waiting] as string[]).includes(hub.statuses[botId]?.status ?? ''),
  });
  // A BA project opens on its last conversation (the bot resumes that session too), not an empty chat.
  restoreChats(project.mode(), chats, hub);
  const asana = new AsanaService({
    token: () => secrets.mcpSecret(ASANA_TOKEN_SECRET) ?? process.env.ASANA_ACCESS_TOKEN,
    setToken: (token) => secrets.setMcpSecrets({ [ASANA_TOKEN_SECRET]: token }),
    urls: () => linksOf(project).filter((l) => l.kind === 'asana').map((l) => l.url),
  });
  boardTools.more.push((botId) => asanaTools(asana, (summary) => boardTools.audit?.(botId, summary)));
  boardTools.audit = (botId, summary) => audit.record({ kind: AuditKind.GithubWrite, actor: { type: ActorType.Bot, name: botId }, summary, botId, decision: 'allowed' });
  const handoff = new HandoffService({
    root: project.root,
    bots: () => project.bots.list(),
    itemDetail: (id) => github.itemDetail(id),
    startGoal: (brief, title, sources) => goals.start(brief, title, sources),
    sendToBot: (botId, text) => void team.send(botId, text).catch(() => {}),
    guard: (text, source) => security.guardUntrusted(text, source, {}),
    noGoals: () => project.mode() === 'ba',
  });
  const sentry = new SentryService(project.paths.sentryFile, secrets);
  // Workspaces: the other repos' committed sentry.json projects join the Sentry page.
  sentry.useRepos(registry.primaryId, () =>
    registry
      .list()
      .filter((r) => !r.primary)
      .map((r) => {
        const cfg = readJson<{ org?: string; projects?: string[] } | null>(path.join(r.root, '.cox', 'sentry.json'), null);
        return { repo: r.id, config: cfg && typeof cfg === 'object' ? { ...(typeof cfg.org === 'string' ? { org: cfg.org } : {}), ...(Array.isArray(cfg.projects) ? { projects: cfg.projects.filter((p: unknown): p is string => typeof p === 'string') } : {}) } : null };
      }),
  );
  const sentryHandoff = (input: Parameters<typeof handoffSentry>[1]) =>
    handoffSentry(
      {
        root: project.root,
        bots: () => project.bots.list(),
        detail: (id) => sentry.detail(id),
        startGoal: (brief, title, sources) => goals.start(brief, title, sources),
        sendToBot: (botId, text) => void team.send(botId, text).catch(() => {}),
        guard: (text, source) => security.guardUntrusted(text, source, {}),
        hasSentryTools: (bot) => mcp.hasServerFor(bot, 'sentry'),
        repoRoot: (repo) => (registry.isWorkspace && registry.has(repo) ? registry.root(repo) : undefined),
      },
      input,
    );
  const models = new ModelCatalog(provider, project.root);
  const account = new AccountMonitor(provider, hub, project.root);

  const token = createSessionToken();
  const url = `http://${PUBLIC_HOST}:${opts.port}/?${TOKEN_QUERY}=${token}`;
  const alerts = new AlertService({
    hub,
    channel: createAlertChannel(),
    prefsFile: project.paths.alertsFile,
    projectName: project.info().name,
    url: () => url,
    botName: (id) => (id ? project.bots.get(id)?.name : undefined),
  });
  // Phone approvals: reasons of pending requests come from the live events.
  const requestReasons = new Map<string, string>();
  hub.onEvent((e) => {
    if (e.type === AgentEventType.PermissionRequest) requestReasons.set(e.requestId, e.reason);
    if (e.type === AgentEventType.PermissionResolved) requestReasons.delete(e.requestId);
  });
  const remote = new RemoteService({
    port: opts.port,
    startTunnel: startCloudflared,
    bots: () => project.bots.list(),
    gate: permissions,
    notifications,
    goals,
    tasks: () => project.tasks.list(),
    audit: (e) => audit.record(e),
    reasonOf: (id) => requestReasons.get(id),
  });
  const inbox = new InboxService({
    bots: () => project.bots.list(),
    gate: permissions,
    notifications,
    goals,
    tasks: () => project.tasks.list(),
    goalOf: (botId) => hub.contextOf(botId)?.goalId,
    reasonOf: (id) => requestReasons.get(id),
    audit: (e) => audit.record(e),
    humanName,
  });
  // Intake: Linear/Jira, every issue source behind one interface, Teams, PR reviews.
  const intakeAudit = (summary: string, detail?: Record<string, unknown>) => {
    const by = typeof detail?.by === 'string' ? detail.by : null;
    audit.record({
      kind: AuditKind.Intake,
      actor: by?.startsWith('sync rule') ? { type: ActorType.Policy, name: by } : { type: ActorType.Human, name: humanName() },
      summary,
      ...(detail ? { detail } : {}),
    });
  };
  const integrationsDir = path.join(project.paths.dir, 'integrations');
  const tracker = (id: 'linear' | 'jira') =>
    new TrackerService({
      tracker: id,
      dir: integrationsDir,
      root: project.root,
      secrets,
      bots: () => project.bots.list(),
      startGoal: (brief, title, sources) => goals.start(brief, title, sources),
      sendToBot: (botId, text) => void team.send(botId, text).catch(() => {}),
      guard: (text, source) => security.guardUntrusted(text, source, {}),
      audit: intakeAudit,
    });
  const trackers = { linear: tracker('linear'), jira: tracker('jira') };
  const sources = new IssueSources()
    .add(githubSource(github, handoff))
    .add(sentrySource(sentry, sentryHandoff))
    .add(trackers.linear.asSource())
    .add(trackers.jira.asSource());
  const intake = new IntakeService({
    goals: { list: () => goals.list(), start: (brief, title) => goals.start(brief, title), approve: (id) => goals.approve(id), replan: (id, fb) => goals.replan(id, fb) },
    gate: permissions,
    sources,
    inspect: (text, source) => security.inspect(text, source, {}),
    botName: (id) => project.bots.get(id)?.name ?? id,
    audit: (e) => audit.record(e),
  });
  const teams = new TeamsService({
    configFile: path.join(integrationsDir, 'teams.json'),
    stateFile: path.join(project.paths.runs, 'teams.json'),
    secrets,
    intake,
    goals: { list: () => goals.list(), approve: (id) => goals.approve(id) },
    tunnelUrl: () => {
      const st = remote.status();
      return st.state === 'on' ? st.url : undefined;
    },
    audit: (e) => audit.record(e),
  });
  goalWatch.on((c) => teams.onGoalChange(c));
  goalWatch.on((c) => {
    const event = startedBuilding(c) ? 'started' : c.kind === 'pr' ? 'pr' : null;
    if (!event) return;
    for (const t of Object.values(trackers)) {
      void t.onGoalEvent(c.goal, event).then((errors) => {
        if (errors.length) void notifications.create({ kind: NotificationKind.Info, title: `${t.label} status sync failed`, body: errors.join('\n'), goalId: c.goal.id });
      });
    }
  });
  goalWatch.check(project.goals.list());
  const reviews = new PrReviewService({
    root: project.root,
    file: path.join(project.paths.runs, 'reviews.json'),
    diffDir: path.join(project.paths.runs, 'reviews'),
    worktreeDir: worktreeHome(project.root),
    bots: () => project.bots.list(),
    dispatch: (botId, text, o) => team.dispatch(botId, text, 'human', { cwd: o.cwd }),
    strict: (botId, reason) => permissions.setStrict(botId, reason),
    audit: (e) => audit.record(e),
    repos: () => registry.list().filter((r) => !r.primary).map((r) => ({ id: r.id, root: r.root })),
  });
  const requirements = new RequirementsService({
    root: project.root,
    file: project.paths.requirementsFile,
    dir: project.paths.requirementsDir,
    bots: () => project.bots.list(),
    dispatch: (botId, text, o) => team.dispatch(botId, text, 'human', { cwd: o.cwd }),
    startGoal: (brief, title, reqs) => goals.start(brief, title, [], undefined, [], { requirements: reqs }),
    changed: (packs) => hub.state({ type: StateType.Requirements, requirements: packs }),
    asana: {
      create: (input) => asana.create(input),
      update: (gid, change) => asana.update(gid, change),
    },
    // BA projects: stories go to the connected GitHub board, with the BA blueprint's status and labels.
    publisher: {
      createCard: (input) => githubEditor.createCard(input),
      edit: (itemId, change) => githubEditor.edit(itemId, change),
      defaults: () => {
        const bp = loadBlueprint(project.root);
        const stories = (bp?.data as { stories?: { status?: { draft?: string; ready?: string }; labels?: string[] } } | undefined)?.stories;
        return {
          repos: linksOf(project).filter((l) => l.kind === 'github-repo').map((l) => l.url.replace('https://github.com/', '')),
          ...(stories?.status?.draft ? { status: stories.status.draft } : {}),
          ...(stories?.status?.ready ? { readyStatus: stories.status.ready } : {}),
          labels: Array.isArray(stories?.labels) ? stories.labels.map(String) : [],
        };
      },
    },
  });
  const runnerOpts = { root: project.root, port: opts.port, provider: provider.id, logFile: project.paths.daemonLog };
  const automation = new AutomationService({
    repo: new AutomationRepository(
      {
        schedules: project.paths.schedulesFile,
        triggers: project.paths.triggersFile,
        personalSchedules: project.paths.personalSchedulesFile,
        personalTriggers: project.paths.personalTriggersFile,
      },
      () => parseOwner(ownerName()),
    ),
    stateFile: project.paths.automationStateFile,
    historyFile: project.paths.automationHistoryFile,
    pushState: (snapshot) => hub.state({ type: StateType.Automation, automation: snapshot }),
    isActive: () => hub.isActive,
    onPresence: (fn) => hub.onPresence(fn),
    startGoal: (a) => {
      const template = a.templateId ? project.goalTemplates.get(a.templateId) : undefined;
      if (a.templateId && !template) throw new Error(`Unknown goal template "${a.templateId}".`);
      const text = template ? composeBrief(template, a.fields ?? {}, a.brief) : a.brief;
      const goal = goals.start(text, a.title, [], template?.securityReview, [], template ? { template: { id: template.id, name: template.name }, guidance: template.guidance } : {});
      return a.budgetUsd ? goals.update(goal.id, { budgetUsd: a.budgetUsd }) : goal;
    },
    approvePlan: (id) => void goals.approve(id),
    setGoalBudget: (id, usd) => void goals.update(id, { budgetUsd: usd }),
    goals: () => goals.list(),
    sendToBot: (botId, text) => void team.send(botId, text).catch(() => {}),
    handoff: (source, input) => {
      const s = sources.get(source);
      if (!s) throw new Error(`Unknown source "${source}".`);
      return s.handoff(input);
    },
    trackerIssues: async (id) => {
      const t = trackers[id];
      if (!t.ready()) return null;
      const page = await t.issues({}, { refresh: true });
      return page.issues.map((i) => ({ id: i.id, title: `${i.key}: ${i.title}`, url: i.url, status: i.state.name }));
    },
    notify: (n) => void notifications.create(n),
    notifications: () => notifications.list(),
    pendingApprovals: () => permissions.pendingRequests().length,
    ledgerSince: (since) => ledger.list({ since }),
    spentToday: () => ledger.spentToday(),
    settings: () => project.settings.get(),
    sentryIssues: async (o) => {
      const st = sentry.status();
      if (!st.config || !st.hasToken) return null;
      const page = await sentry.issues({ sort: o?.sort ?? 'new', period: '24h', status: 'unresolved' });
      return page.issues;
    },
    startAutopilot: (issueId, o) => autopilot.startFromSentry(issueId, { ...o, by: 'automation' }),
    githubCards: async () => {
      if (!github.config()) return null;
      const board = await github.board({ refresh: true });
      const names = new Map(board.project.columns.map((c) => [c.id, c.name]));
      return board.items.map((i) => ({ id: i.id, title: i.title, ...(i.url ? { url: i.url } : {}), status: i.statusId ? (names.get(i.statusId) ?? '') : '' }));
    },
    webhook: (ch) => (ch === 'slack' ? secrets.read().slackWebhook : secrets.read().teamsWebhook),
    projectName: project.info().name,
    url: () => url,
    audit: (summary, detail) => audit.record({ kind: AuditKind.Automation, actor: { type: ActorType.Human, name: humanName() }, summary, ...(detail ? { detail } : {}) }),
    human: ownerName,
  });
  const runner = {
    status: () => backgroundStatus(runnerOpts),
    install: async () => {
      const st = await installBackground(runnerOpts);
      audit.record({ kind: AuditKind.Automation, actor: { type: ActorType.Human, name: humanName() }, summary: 'Background mode installed' });
      return st;
    },
    uninstall: async () => {
      const st = await uninstallBackground(runnerOpts);
      audit.record({ kind: AuditKind.Automation, actor: { type: ActorType.Human, name: humanName() }, summary: 'Background mode removed' });
      return st;
    },
  };
  const room = new RoomService({
    file: path.join(project.paths.runs, 'room.json'),
    port: opts.port,
    secret: roomSecret(secrets),
    owner: () => parseUser(ownerName()),
    startTunnel: startCloudflared,
    // An extra listener on the chosen LAN address, only while the owner shares on the network.
    listenLan: (address) =>
      new Promise((resolve, reject) => {
        const s = serve({ fetch: app.fetch, port: opts.port, hostname: address }, () => {
          injectWebSocket(s);
          resolve({ close: () => s.close() });
        });
        s.once('error', reject);
      }),
    audit: (summary, detail) => audit.record({ kind: AuditKind.Settings, actor: { type: ActorType.Human, name: ownerName() }, summary, ...(detail ? { detail } : {}) }),
  });
  const { app, injectWebSocket } = createApp({
    token,
    engine,
    hostBridge,
    project,
    team,
    hub,
    models,
    goals,
    alerts,
    github,
    githubEditor,
    capacity,
    wiki,
    chats: project.mode() === 'ba' ? chats : undefined,
    asana,
    handoff,
    ledger,
    audit,
    humanAudit: humanAudit(audit, humanName),
    secrets,
    mcp,
    sentry,
    sentryHandoff,
    remote,
    inbox,
    room,
    automation,
    runner,
    security,
    uploads,
    context,
    workspace,
    proof,
    trackers,
    teams,
    reviews,
    requirements,
    autopilot,
    humanName,
    boardChanged,
    router: createClientMessageRouter({ hub, team, permissions, previews, notifications, queue }),
    onConnect: () => {
      pushProjectState(project, hub);
      findings.push();
      mcp.push();
      automation.push();
      workspace.push();
    },
  });
  const stopWatching = watchProject(project, hub, () => void mcp.refresh(), () => context.changed());

  const server = await new Promise<ReturnType<typeof serve>>((resolve, reject) => {
    const s = serve({ fetch: app.fetch, port: opts.port, hostname: BIND_HOST }, () => resolve(s));
    s.once('error', reject);
  });
  injectWebSocket(server);
  models.warm();
  account.start();
  mcp.start();
  automation.start();
  context.start();
  workspace.start();
  writeSession(project.paths.sessionFile, { port: opts.port, token, url, pid: process.pid, startedAt: new Date().toISOString() });

  return {
    url,
    close: async () => {
      team.stop();
      account.stop();
      mcp.stop();
      automation.stop();
      context.stop();
      workspace.stop();
      clearSession(project.paths.sessionFile);
      remote.close();
      teams.close();
      room.close();
      previews.closeAll();
      await stopWatching();
      server.close();
    },
  };
}
