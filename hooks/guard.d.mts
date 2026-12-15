// Types for guard.mjs, so TypeScript projects (the Cox server) can import its decision logic.

export interface HookInput {
  tool_name: string;
  tool_input?: Record<string, unknown>;
  cwd?: string;
}

export interface DecideOptions {
  /** Branch checked out in the project; read from `root`/.git when omitted. */
  branch?: string;
  /** The shell's working directory (defaults to `root`). */
  cwd?: string;
}

export type GuardDecision = { block: string } | { ask: string } | null;

export function readList(yaml: string, key: string): string[];
export function readScalar(yaml: string, parent: string, key: string): string | undefined;
export function globToRegExp(glob: string): RegExp;
export function matchesAny(rel: string, globs: string[]): boolean;
export function decide(input: HookInput, root: string, yaml?: string, opts?: DecideOptions): GuardDecision;
export function parseShell(cmd: string): { segments: string[][]; nested: string[] };
export function currentBranch(dir: string): string | undefined;
export function repoRootFor(dir: string, root: string): string;
