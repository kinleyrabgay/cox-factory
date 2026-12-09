import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WikiService, pageFile, wikiId, type Run } from '../src/server/ba/wiki.service.js';
import { wikiTools } from '../src/server/agents/tools/wiki.tools.js';

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' });

/** A bare repo stands in for GitHub's acme/web.wiki; `gh repo clone` becomes a plain git clone of it. */
function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cox-wiki-'));
  const remote = path.join(base, 'web.wiki.git');
  git(base, 'init', '--quiet', '--bare', '-b', 'master', remote);
  const seed = path.join(base, 'seed');
  git(base, 'clone', '--quiet', remote, seed);
  fs.writeFileSync(path.join(seed, 'Home.md'), '# Home\nWelcome to the portal.\n');
  fs.writeFileSync(path.join(seed, 'Release-notes.md'), '# Release notes\n- 1.0 export invoices\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '--quiet', '-m', 'seed');
  git(seed, 'push', '--quiet', 'origin', 'HEAD:master');
  const run: Run = async (cmd, args, cwd) => {
    if (cmd === 'gh') return execFileSync('git', ['clone', '--quiet', remote, args[3]!], { cwd, encoding: 'utf8' });
    return execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' });
  };
  let t = 1_000_000;
  const svc = new WikiService({ urls: () => ['https://github.com/acme/web/wiki'], dir: path.join(base, 'clones'), run, now: () => (t += 60_000) });
  return { svc, remote, seed, base };
}

describe('wiki', () => {
  it('names wikis and page files like GitHub does', () => {
    expect(wikiId('https://github.com/Acme/web/wiki')).toBe('acme-web');
    expect(pageFile('Release notes')).toBe('Release-notes.md');
  });

  it('clones, lists pages (Home first), reads and searches', async () => {
    const { svc } = setup();
    const [w] = await svc.list();
    expect(w).toMatchObject({ id: 'acme-web', pages: [{ name: 'Home' }, { name: 'Release notes' }] });
    expect((await svc.read('acme-web', 'Release notes')).text).toContain('export invoices');
    expect(await svc.search('invoices')).toEqual([{ wiki: 'acme-web', page: 'Release notes', line: 2, text: '- 1.0 export invoices' }]);
    await expect(svc.read('acme-web', '../etc/passwd')).rejects.toThrow(/not a valid page name/);
    await expect(svc.read('nope', 'Home')).rejects.toThrow(/No linked wiki/);
  });

  it('writes and deletes pages by committing and pushing', async () => {
    const { svc, remote, base } = setup();
    const out = await svc.write('acme-web', 'Sprint 12', '# Sprint 12\nDone: US-1', 'Sprint 12 summary');
    expect(out).toEqual({ name: 'Sprint 12', file: 'Sprint-12.md', created: true });
    const check = path.join(base, 'check');
    git(base, 'clone', '--quiet', remote, check);
    expect(fs.readFileSync(path.join(check, 'Sprint-12.md'), 'utf8')).toContain('Done: US-1');
    expect(git(check, 'log', '-1', '--format=%s').trim()).toBe('Sprint 12 summary');
    await svc.remove('acme-web', 'Sprint 12');
    git(check, 'pull', '--quiet');
    expect(fs.existsSync(path.join(check, 'Sprint-12.md'))).toBe(false);
  });

  it('replays an edit on top of someone else’s change', async () => {
    const { svc, seed } = setup();
    await svc.list();
    fs.writeFileSync(path.join(seed, 'Other.md'), 'from someone else\n');
    git(seed, 'add', '.');
    git(seed, 'commit', '--quiet', '-m', 'other');
    git(seed, 'push', '--quiet', 'origin', 'HEAD:master');
    await svc.write('acme-web', 'Home', '# Home\nUpdated.');
    expect(svc.pages('acme-web').map((p) => p.name)).toContain('Other');
  });

  it('gives BA bots wiki tools that write and audit', async () => {
    const { svc } = setup();
    const audits: string[] = [];
    const tools = wikiTools(svc, (s) => audits.push(s));
    const t = (n: string) => tools.find((x) => x.name === n)!;
    expect(await t('wiki_list').handler({})).toMatch(/acme-web .*\n- Home\n- Release notes/);
    expect(await t('wiki_write').handler({ page: 'Glossary', text: '# Glossary' })).toMatch(/Created Glossary/);
    expect(audits).toEqual(['Created wiki page acme-web › Glossary']);
  });
  it('opens pages whose GitHub file names use Unicode dashes or brackets', async () => {
    const { svc, seed } = setup();
    fs.writeFileSync(path.join(seed, 'AAM002\u2010-Role-Management.md'), '# Roles\n');
    fs.writeFileSync(path.join(seed, 'AAM005-\u2010-User-Management-[Customer].md'), '# Users\n');
    git(seed, 'add', '.');
    git(seed, 'commit', '--quiet', '-m', 'more');
    git(seed, 'push', '--quiet', 'origin', 'HEAD:master');
    const [w] = await svc.list();
    const odd = w!.pages.filter((p) => p.name.startsWith('AAM'));
    expect(odd).toHaveLength(2);
    for (const p of odd) expect((await svc.read('acme-web', p.name)).text).toMatch(/^# (Roles|Users)/);
    await expect(svc.read('acme-web', '../etc/passwd')).rejects.toThrow(/not a valid page name/);
  });
});
