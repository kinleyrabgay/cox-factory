import { describe, expect, it } from 'vitest';
import { assess, MONEY_PATTERNS, parseDiff } from '../packages/cox-factory/skills/cox-mode/risk.mjs';

const f = (path: string, added: string[] = ['x'], removedLines: string[] = []) => ({ path, added, removed: removedLines.length, removedLines });

describe('risk.mjs: passes decided from the diff', () => {
  it('a small pure fix takes the fast lane with no extra passes', () => {
    const r = assess([f('libs/orders/services/order-bl.ts', ['return Math.floor(days / DAYS_PER_MONTH);']), f('libs/orders/services/order-bl.spec.ts', ['[30, 1],'])]);
    expect(r).toMatchObject({ security: false, adversary: false, fastLane: true, files: 2 });
  });
  it('money logic in added or removed lines needs the adversary pass and leaves the fast lane', () => {
    expect(assess([f('src/termination.ts', ['const etfFee = months * mrc;'])])).toMatchObject({ adversary: true, security: true, fastLane: false });
    expect(assess([f('src/billing.constant.ts', [], ['export const LATE_FEE_GRACE_DAYS = 15;'])])).toMatchObject({ adversary: true });
  });
  it('does not mistake ordinary words for money', () => {
    for (const s of ['feedback', 'totalCount', 'coffee', 'remainingMonths(days)']) expect(MONEY_PATTERNS.test(s), s).toBe(false);
    for (const s of ['price', 'etfFee', 'MRC', 'TAX_RATE', 'invoiceId']) expect(MONEY_PATTERNS.test(s), s).toBe(true);
  });
  it('security paths and risky code need the security pass, tests do not', () => {
    expect(assess([f('src/routes/files.ts')]).security).toBe(true);
    expect(assess([f('package.json')]).security).toBe(true);
    expect(assess([f('src/view.ts', ['el.innerHTML = html'])]).security).toBe(true);
    expect(assess([f('src/view.spec.ts', ['el.innerHTML = html'])]).security).toBe(false);
    expect(assess([f('src/a.ts', ['const t = inject(InjectionToken)'])]).security).toBe(false);
  });
  it('blueprint paths add to the built-in ones', () => {
    const yaml = 'security_paths:\n  - libs/**/graphql/**\nhigh_risk_paths: ["libs/features/case/**"]\n';
    expect(assess([f('libs/x/graphql/q.ts')], yaml).security).toBe(true);
    expect(assess([f('libs/features/case/a.ts')], yaml).adversary).toBe(true);
  });
  it('too many files or lines leaves the fast lane; plan notes do not count', () => {
    expect(assess(Array.from({ length: 5 }, (_, i) => f(`src/f${i}.ts`))).fastLane).toBe(false);
    expect(assess([f('src/a.ts', Array.from({ length: 90 }, () => 'x'))]).fastLane).toBe(false);
    expect(assess([f('src/a.ts'), f('.plan/x/plan.md', Array.from({ length: 200 }, () => 'note'))]).files).toBe(1);
  });
  it('plan notes, docs and snapshots do not count toward lines', () => {
    const r = assess([f('src/a.ts', ['x', 'y']), f('.plan/x/plan.md', Array.from({ length: 200 }, () => 'n')), f('README.md', Array.from({ length: 50 }, () => 'n')), f('src/__snapshots__/a.snap', Array.from({ length: 300 }, () => 'n'))]);
    expect(r).toMatchObject({ lines: 2, fastLane: true, lite: true });
  });
  it('lite fits a modal and its wiring, not bigger or risky work', () => {
    const modal = [...Array.from({ length: 9 }, (_, i) => f(`libs/case/src/m${i}.ts`, Array.from({ length: 30 }, () => 'x')))];
    expect(assess(modal)).toMatchObject({ fastLane: false, lite: true });
    expect(assess(Array.from({ length: 13 }, (_, i) => f(`src/f${i}.ts`))).lite).toBe(false);
    expect(assess([f('src/a.ts', Array.from({ length: 401 }, () => 'x'))]).lite).toBe(false);
    expect(assess([f('src/termination.ts', ['const etfFee = months * mrc;'])]).lite).toBe(false);
  });
  it('parses a unified=0 diff', () => {
    const d = parseDiff('diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,2 @@\n-old\n+new\n+more\n');
    expect(d).toEqual([{ path: 'src/a.ts', added: ['new', 'more'], removed: 1, removedLines: ['old'] }]);
  });
});
