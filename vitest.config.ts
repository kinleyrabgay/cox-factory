import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

const web = (p: string) => fileURLToPath(new URL(`./web/${p}`, import.meta.url));

export default defineConfig({
  // The web app's aliases, so tests can cover its pure libs (transcript folding, tool sentences).
  resolve: {
    alias: [
      { find: /^@shared$/, replacement: web('lib/shared.ts') },
      { find: /^@\//, replacement: web('') },
    ],
  },
  test: {
    // Agent worktrees (Claude Code) hold full copies of the repo; never run their tests.
    exclude: [...configDefaults.exclude, '.claude/**', 'packages/cox-factory/evals/tasks/**'],
    // Tests make throwaway git commits. A developer's global `commit.gpgsign` would sign each one, and
    // gpg fails under parallel load ("Cannot allocate memory"), so turn signing off for test git calls.
    env: { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'commit.gpgsign', GIT_CONFIG_VALUE_0: 'false', GIT_CONFIG_KEY_1: 'tag.gpgsign', GIT_CONFIG_VALUE_1: 'false' },
  },
});
