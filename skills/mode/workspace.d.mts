// Types for workspace.mjs, so the test suite can import it.
export interface WorkspaceRepo { name: string; path: string; mode: 'build' | 'read-only'; consumes: string[]; provides?: string }
export interface RepoFacts { exists: boolean; git: boolean; blueprint: boolean; branch?: string | null; base?: string; onBase?: boolean; dirty?: number; remote?: string | null }
export interface Workspace { root: string; repos: WorkspaceRepo[]; problems: string[] }
export type WorkspaceStatus =
  | { kind: 'none' }
  | { kind: 'workspace' | 'member'; root: string; member?: string; repos: (WorkspaceRepo & RepoFacts & { abs: string })[]; order: string[][]; problems: string[] };
export const WORKSPACE_FILE: string;
export const MODES: string[];
export function findWorkspace(start: string): string | undefined;
export function validateWorkspace(value: unknown, root: string): { repos: WorkspaceRepo[]; problems: string[] };
export function buildOrder(repos: WorkspaceRepo[], only?: string[]): { order: string[][]; cycle: string[] };
export function readWorkspace(root: string): Workspace | undefined;
export function repoFacts(dir: string): RepoFacts;
export function status(start: string): WorkspaceStatus;
export function discoverRepos(dir: string, depth?: number): ({ path: string } & RepoFacts)[];
