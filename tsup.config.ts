import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { cli: 'src/cli/index.ts' },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  clean: false,
  sourcemap: true,
  // Keep runtime deps external; they are installed with the package.
  skipNodeModulesBundle: true,
  // cox-factory's blueprint presets and templates, for `cox blueprint init` and the web UI.
  onSuccess: 'rm -rf dist/factory && mkdir -p dist/factory && cp -R packages/cox-factory/skills/blueprint/stacks packages/cox-factory/skills/blueprint/templates dist/factory/',
});
