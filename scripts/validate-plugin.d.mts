// Types for validate-plugin.mjs, so the test suite can import it.
export const SKILL_KEYS: Set<string>;
export const AGENT_KEYS: Set<string>;
export const DESCRIPTION_MAX: number;
export function parseFrontmatter(text: string): { data: Record<string, string>; errors: string[] };
export function localLinks(text: string): string[];
export function changelogVersion(file: string): string | null;
export function validate(root?: string): { where: string; message: string }[];
