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
  // cox-factory's skills (and the blueprint presets inside them), installed into projects by Cox.
  onSuccess: 'rm -rf dist/factory && mkdir -p dist/factory/.claude-plugin && cp -R packages/cox-factory/skills dist/factory/skills && cp packages/cox-factory/.claude-plugin/plugin.json dist/factory/.claude-plugin/',
});
