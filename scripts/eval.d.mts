// Types for eval.mjs, so the Cox test suite can import its fixture checks.
import type { EvalTask } from '../evals/lib.mjs';
export interface FromRef { ref: string; paths: string[] }
export type LoadedTask = EvalTask & {
  dir: string;
  git?: { url: string; ref?: string };
  overlay?: FromRef;
  hidden?: FromRef;
  solution?: { ref: string; paths?: string[]; mayFail?: string[] };
  setup?: string[];
  checks?: Record<string, string>;
};
export function loadTasks(dir: string, only?: string[]): LoadedTask[];
export function prepare(task: LoadedTask): { work: string; base: string };
export function changedSince(work: string, base: string): { files: string[]; lines: number };
export function hiddenCheck(task: LoadedTask, work: string, base?: string): { passed: boolean; checks: Record<string, boolean>; output: string };
export function fromRef(work: string, spec: FromRef): void;
export function checkFixtures(tasks: LoadedTask[]): { id: string; failsBefore: boolean; passesAfter: boolean | null; ok: boolean }[];
