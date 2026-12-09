import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LEGACY_PLAN_ROOT, PLAN_ROOT, planDir } from '../src/core/blueprint/plan-folder.js';
import { assess } from '../packages/cox-factory/skills/cox-mode/risk.mjs';

describe('plan folders: .plans/', () => {
  it('creates new plan folders in .plans/', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-plans-'));
    expect(PLAN_ROOT).toBe('.plans');
    expect(planDir(root, { id: 'G-3', title: 'Export CSV' })).toBe(path.join(root, '.plans', 'g-3-export-csv'));
  });

  it("still finds an older goal's folder in .plan/ (projects that started before the rename)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-plans-'));
    fs.mkdirSync(path.join(root, LEGACY_PLAN_ROOT, 'g-2-old-title'), { recursive: true });
    expect(planDir(root, { id: 'G-2', title: 'New title' })).toBe(path.join(root, '.plan', 'g-2-old-title'));
    fs.mkdirSync(path.join(root, PLAN_ROOT, 'g-2-moved'), { recursive: true });
    expect(planDir(root, { id: 'G-2', title: 'New title' })).toBe(path.join(root, '.plans', 'g-2-moved'));
  });

  it('risk.mjs leaves both .plans/ and an old .plan/ out of the code count', () => {
    const f = (p: string) => ({ path: p, added: Array.from({ length: 50 }, () => 'note'), removed: 0 });
    const r = assess([f('src/a.ts'), f('.plans/x/plan.md'), f('.plan/y/plan.md')]);
    expect(r.files).toBe(1);
  });
});
