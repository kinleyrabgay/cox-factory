export const DEFAULT_DENY: string[];
export const DENY_FILE: string;
export function readDenyFile(file?: string): string[];
export function parseArgs(argv: string[]): { push: boolean; repo: string; ref: string; deny: string[]; help?: boolean };
export function scanPrivate(dir: string, files: string[], deny: string[]): { file: string; line: number; word: string }[];
