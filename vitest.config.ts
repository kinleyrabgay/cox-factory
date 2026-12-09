import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // The eval tasks hold their own (hidden) tests; agent worktrees hold full copies of the repo.
    exclude: [...configDefaults.exclude, '.claude/**', 'evals/tasks/**'],
    // Tests make throwaway git commits. A developer's global `commit.gpgsign` would sign each one, and
    // gpg fails under parallel load ("Cannot allocate memory"), so turn signing off for test git calls.
    env: { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'commit.gpgsign', GIT_CONFIG_VALUE_0: 'false', GIT_CONFIG_KEY_1: 'tag.gpgsign', GIT_CONFIG_VALUE_1: 'false' },
  },
});
