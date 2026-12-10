// Types for lint.mjs, so the test suite can import it.
export interface LintIssue { level: 'error' | 'warn'; where: string; message: string }
export interface LintRule { id?: string; level?: string; rule?: string }
export const SECRET: RegExp;
export function topScalar(yaml: string, key: string): string | undefined;
export function hasBlock(yaml: string, key: string): boolean;
export function readRules(yaml: string): LintRule[];
export function readMirror(yaml: string): [string, string][];
export function readModels(yaml: string): [string, string][];
export const MODEL_ROLES: string[];
export function isModel(model: string): boolean;
export function lint(root: string): LintIssue[];
