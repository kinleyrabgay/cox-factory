// Types for checks.mjs, so the test suite can import it.
export interface PlannedCheck { name: string; key: string; cmd: string }
export interface CheckResult { name: string; cmd: string; status: 'pass' | 'fail' | 'reused' | 'skipped'; exit?: number; seconds?: number; at?: string; tail?: string; note?: string }
export interface StoredCheck { tree: string | null; name?: string; cmd: string; cwd: string; exit: number; seconds: number; at: string }
export interface ChecksSummary { repo: string; set: string; code?: string | null; green: boolean; nothing?: boolean; ran?: number; reused?: number; results: CheckResult[]; log?: string; note?: string }
export interface ChecksOptions { set?: 'full' | 'fast'; only?: string[]; base?: string; out?: string; fresh?: boolean; maxAge?: number; now?: number }
export const CHECKS: string[];
export const SETS: string[];
export const MAX_AGE_MINUTES: number;
export function readCommands(yaml: string): Record<string, string>;
export function planChecks(commands: Record<string, string>, set?: string, only?: string[]): PlannedCheck[];
export function expandFiles(cmd: string, files: string[]): string | null;
export function treeId(dir: string): string | null;
export function changedFiles(dir: string, base: string): string[];
export function findReusable(entries: StoredCheck[], key: { tree: string | null; cmd: string; cwd: string }, now?: number, maxAgeMinutes?: number): StoredCheck | undefined;
export function runChecks(root: string, opts?: ChecksOptions): ChecksSummary;
export function parseArgs(argv: string[]): ChecksOptions & { repo?: string; tree?: boolean; help?: boolean; bad?: boolean };
