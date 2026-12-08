// Types for risk.mjs, so the Cox test suite can import it.
export interface DiffFile { path: string; added: string[]; removed?: number; removedLines?: string[] }
export interface Risk { security: boolean; adversary: boolean; fastLane: boolean; files: number; lines: number; reasons: { security: string[]; adversary: string[] } }
export function assess(files: DiffFile[], yaml?: string): Risk;
export function parseDiff(text: string): DiffFile[];
export function readList(yaml: string, key: string): string[];
export const MONEY_PATTERNS: RegExp;
export const FAST_LANE: { maxFiles: number; maxLines: number };
