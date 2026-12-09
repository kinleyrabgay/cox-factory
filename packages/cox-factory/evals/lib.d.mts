// Types for lib.mjs, so the Cox test suite can import it.
export interface EvalTask { id: string; prompt: string; playbook?: string; check?: string; scope?: string[]; forbidden?: string[]; ignore?: string[]; maxBudgetUsd?: number }
export interface ClaudeRun { ok: boolean; costUsd: number; durationMs: number; turns: number; subtype?: string }
export interface Score { passed: boolean; checkPassed: boolean; checks: Record<string, boolean>; failedChecks: string[]; forbidden: number; outOfScope: number; diffLines: number; filesChanged: number; costUsd: number; minutes: number; turns: number; finished: boolean }
export interface RunResult { task: string; arm: string; run: number; score: Score }
export const ARMS: string[];
export const UNATTENDED: string;
export function buildPrompt(task: EvalTask, arm: string): string;
export function claudeArgs(task: EvalTask, arm: string, o: { pluginDir: string; model?: string; budgetUsd?: number; extra?: string[] }): string[];
export function parseClaudeJson(stdout: string): ClaudeRun;
export function costBreakdown(stdout: string, totalUsd: number): { agent: string; usd: number; turns: number }[];
export function parseNumstat(out: string): { files: string[]; lines: number; perFile: Record<string, number> };
export function codeLines(diff: { files: string[]; lines: number; perFile?: Record<string, number> }, task?: EvalTask): number;
export function scopeCheck(files: string[], task: EvalTask): { outOfScope: string[]; forbidden: string[] };
export function scoreRun(o: { checkPassed: boolean; checks?: Record<string, boolean>; claude: ClaudeRun; diff: { files: string[]; lines: number; perFile?: Record<string, number> }; scope: { outOfScope: string[]; forbidden: string[] }; task?: EvalTask }): Score;
export function summarize(results: RunResult[]): Record<string, { runs: number; passRate: number; hiddenPassRate: number; projectChecksFailed: number; forbidden: number; outOfScope: number; meanCostUsd: number; medianMinutes: number; medianDiffLines: number }>;
export function renderReport(results: RunResult[], meta?: { date?: string; model?: string; runs?: number }): string;
