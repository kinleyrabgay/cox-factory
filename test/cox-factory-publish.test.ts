import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DENY, parseArgs, readDenyFile, scanPrivate } from '../packages/cox-factory/scripts/publish.mjs';

describe('cox-factory publish', () => {
  it('is a dry run unless --push, and takes extra private strings', () => {
    const o = parseArgs(['--deny', 'acme,globex', '--ref', 'v1']);
    expect(o.push).toBe(false);
    expect(o.ref).toBe('v1');
    expect(o.deny).toEqual(expect.arrayContaining([...DEFAULT_DENY, 'acme', 'globex']));
    expect(parseArgs(['--push']).push).toBe(true);
    expect(() => parseArgs(['--force'])).toThrow(/unknown option/);
  });

  it('finds private strings case-insensitively and skips binaries', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-pub-'));
    fs.writeFileSync(path.join(dir, 'a.md'), 'fine\nBuilt for ACME Corp\n');
    fs.writeFileSync(path.join(dir, 'b.md'), 'see /Users/me/x\n');
    fs.writeFileSync(path.join(dir, 'c.png'), Buffer.from([0, 1, 2, 0x61, 0x63, 0x6d, 0x65]));
    expect(scanPrivate(dir, ['a.md', 'b.md', 'c.png', 'missing.md'], ['acme', ...DEFAULT_DENY])).toEqual([
      { file: 'a.md', line: 2, word: 'acme' },
      { file: 'b.md', line: 1, word: '/users/' },
    ]);
  });

  it('reads the local deny file without comments or blanks', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cf-deny-')), 'deny');
    fs.writeFileSync(f, '# private\nacme\n\n  globex  # client\n');
    expect(readDenyFile(f)).toEqual(['acme', 'globex']);
    expect(readDenyFile(path.join(os.tmpdir(), 'nope-cf-deny'))).toEqual([]);
  });

  it('keeps client names out of the published script', () => {
    const src = fs.readFileSync(path.join(__dirname, '../packages/cox-factory/scripts/publish.mjs'), 'utf8').toLowerCase();
    for (const w of readDenyFile()) expect(src).not.toContain(w.toLowerCase());
  });
});
