/** Git/GitHub actions that publish code and therefore pass the security gate. */
export const GitAction = {
  Commit: 'commit',
  Push: 'push',
  PullRequest: 'pull_request',
} as const;
export type GitAction = (typeof GitAction)[keyof typeof GitAction];

const SHELL_C = /\b(?:ba|z|da)?sh\s+(?:-[a-z]+\s+)*-[a-z]*c\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)")/g;
const WRAPPERS: Record<string, Set<string>> = {
  sudo: new Set(['-u', '-g', '-C', '-p', '-r', '-t', '-U', '-h']),
  env: new Set(['-u', '-C', '-S']),
  nice: new Set(['-n']),
  time: new Set(),
  command: new Set(),
  exec: new Set(),
  nohup: new Set(),
};

/** Drop leading `VAR=val` words and wrappers (`sudo -E`, `time`, `env X=1`, ...) so the real command is first. */
function stripWrappers(seg: string): string {
  const t = seg.split(' ');
  let i = 0;
  for (;;) {
    const w = t[i] ?? '';
    if (/^\w+=/.test(w)) i++;
    else if (Object.hasOwn(WRAPPERS, w)) {
      const withArg = WRAPPERS[w]!;
      i++;
      while ((t[i] ?? '').startsWith('-')) if (withArg.has(t[i++]!)) i++;
    } else break;
  }
  return t.slice(i).join(' ');
}

/**
 * The commands a shell line runs: split on `;`, `&`, `&&`, `|`, `||`, newlines, `$(`, backticks and
 * parens, with `bash|sh|zsh -c '…'` bodies unwrapped and leading wrappers removed.
 */
export function commandSegments(command: string): string[] {
  const inner = [...command.matchAll(SHELL_C)].flatMap((m) => commandSegments(m[1] ?? m[2] ?? ''));
  const own = command
    .split(/[;&|\n`()]/)
    .map((raw) => stripWrappers(raw.trim().replace(/\s+/g, ' ')))
    .filter(Boolean);
  return [...own, ...inner];
}

/** Every publishing action a shell command performs (across all its segments, in order, no repeats). */
export function gitActionsOf(command: string): GitAction[] {
  const found = new Set<GitAction>();
  for (const seg of commandSegments(command)) {
    // Skip global options like `git -C dir -c k=v commit`.
    const git = /^git((?:\s+-[cC]\s+\S+|\s+--[\w-]+(?:=\S+)?)*)\s+(\S+)/.exec(seg);
    if (git?.[2] === 'commit') found.add(GitAction.Commit);
    if (git?.[2] === 'push') found.add(GitAction.Push);
    if (/^gh\s+pr\s+create\b/.test(seg)) found.add(GitAction.PullRequest);
  }
  return [...found];
}

/** The first publishing action a shell command performs, or null. */
export function gitActionOf(command: string): GitAction | null {
  return gitActionsOf(command)[0] ?? null;
}

/** `git commit -a` / `--all` commits tracked changes that aren't staged yet. */
export function commitsAll(command: string): boolean {
  return /\bgit\b[^;&|\n]*\bcommit\b[^;&|\n]*(\s-a\b|\s-[a-zA-Z]*a[a-zA-Z]*\b|\s--all\b)/.test(command);
}
