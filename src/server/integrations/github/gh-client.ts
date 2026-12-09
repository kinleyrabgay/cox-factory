import { execFile } from 'node:child_process';

export type GqlVars = Record<string, unknown>;

/** Minimal GitHub GraphQL access; implemented by the `gh` CLI in production, faked in tests. */
export interface GhClient {
  graphql<T>(query: string, variables?: GqlVars): Promise<T>;
}

/** Thrown with a message the UI can show as-is. */
export class GhError extends Error {}

const SCOPE_HINT = 'Run `gh auth refresh -s project` (or `gh auth login`) and try again.';

/** Turn gh's stderr into an actionable message. */
export function explainGhError(stderr: string, code?: string): string {
  if (code === 'ENOENT') return 'Install the GitHub CLI (https://cli.github.com) and run `gh auth login`.';
  const text = stderr.trim();
  if (/not logged|auth login|authentication|401|bad credentials/i.test(text)) return `GitHub CLI isn't logged in. ${SCOPE_HINT}`;
  if (/scope|INSUFFICIENT_SCOPES|read:project|\bproject\b.*permission/i.test(text)) return `The GitHub token is missing the "project" scope. ${SCOPE_HINT}`;
  if (/Could not resolve to a ProjectV2|NOT_FOUND/i.test(text)) return 'Project not found, or you have no access to it.';
  return text.split('\n').find((l) => l.trim()) ?? 'GitHub request failed.';
}

/**
 * Runs `gh api graphql` (never a shell). The query and variables go as one JSON body on stdin,
 * so mutations can take arrays and objects (assignee ids, field values).
 */
export class GhCliClient implements GhClient {
  constructor(private readonly timeoutMs = 30_000) {}

  graphql<T>(query: string, variables: GqlVars = {}): Promise<T> {
    const vars = Object.fromEntries(Object.entries(variables).filter(([, v]) => v !== undefined));
    return new Promise((resolve, reject) => {
      const child = execFile('gh', ['api', 'graphql', '--input', '-'], { timeout: this.timeoutMs, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
        // gh prints GraphQL errors as JSON on stdout and exits non-zero.
        type Reply = { data?: T; errors?: { message: string; type?: string }[] };
        const parsed: Reply | null = (() => {
          try {
            return JSON.parse(stdout) as Reply;
          } catch {
            return null;
          }
        })();
        if (parsed?.errors?.length && (!parsed.data || err)) {
          reject(new GhError(explainGhError(parsed.errors.map((e) => `${e.type ?? ''} ${e.message}`.trim()).join('\n'))));
          return;
        }
        if (err) {
          const code = (err as NodeJS.ErrnoException).code;
          reject(new GhError(explainGhError(String(stderr || stdout || err.message), typeof code === 'string' ? code : undefined)));
          return;
        }
        if (!parsed) {
          reject(new GhError('Unexpected response from the GitHub CLI.'));
          return;
        }
        resolve(parsed.data as T);
      });
      child.stdin?.end(JSON.stringify({ query, variables: vars }));
    });
  }
}
