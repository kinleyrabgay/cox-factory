// Types for scan-private.mjs, so the test suite can import it.
export const DEFAULT_DENY: string[];
export const DENY_FILE: string;
export function readDenyFile(file?: string): string[];
export function parseArgs(argv: string[]): { deny: string[]; help?: boolean };
export function scanPrivate(dir: string, files: string[], deny: string[]): { file: string; line: number; word: string }[];
