import path from 'node:path';
import readline from 'node:readline/promises';
import { formatAddress, syncFromShared, writeShared, type ProjectConfig, type SyncResult } from '../core/workspaces/index.js';

/** Ask a yes/no question; false when there is no terminal to ask in. */
export async function confirm(question: string, def = false): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`${question} ${def ? '[Y/n]' : '[y/N]'} `)).trim();
  rl.close();
  return answer ? /^y(es)?$/i.test(answer) : def;
}

function report(r: SyncResult) {
  if (!r.shared) return;
  const ref = formatAddress({ workspace: r.shared.workspace, project: r.shared.name });
  if (r.cloned.length) console.log(`  ✔ Cloned ${r.cloned.join(', ')}`);
  if (r.created) console.log(`  ✔ Set up project ${ref} from .cox/project.json (${r.project!.repos.map((x) => x.id).join(', ')})`);
  else if (r.updated) console.log(`  ✔ Updated project ${ref} from .cox/project.json (a teammate changed it)`);
  if (r.missing.length) {
    console.log(`\n  Project ${ref} needs ${r.missing.length === 1 ? 'a repo' : 'repos'} that ${r.missing.length === 1 ? "isn't" : "aren't"} on this machine:`);
    for (const m of r.missing) console.log(`    ${m.id}  ${m.remote ? `git clone ${m.remote} ${path.relative(process.cwd(), m.expected) || m.expected}` : `(no remote recorded; expected at ${m.expected})`}`);
    console.log(`  Clone them, or run \`cox project import --clone\`, then start again.\n`);
  }
}

/**
 * The project the team shares in this repo (`.cox/project.json`), set up or refreshed for you.
 * Offers to clone missing repos when there is a terminal. Returns your copy, or null.
 */
export async function teamProject(root: string, opts: { clone?: boolean; ask?: boolean } = {}): Promise<ProjectConfig | null> {
  let r = syncFromShared(root, { clone: !!opts.clone });
  const cloneable = r.missing.filter((m) => m.remote);
  if (r.missing.length && !opts.clone && opts.ask && cloneable.length === r.missing.length) {
    const ref = formatAddress({ workspace: r.shared!.workspace, project: r.shared!.name });
    const names = cloneable.map((m) => m.id).join(', ');
    if (await confirm(`  Project ${ref} also needs ${names}. Clone ${cloneable.length === 1 ? 'it' : 'them'} next to this repo?`, true)) {
      r = syncFromShared(root, { clone: true });
    }
  }
  report(r);
  return r.project;
}

/** After `.cox/` exists in the primary repo, make sure the team's copy is there and current. */
export function shareProject(p: ProjectConfig) {
  try {
    if (writeShared(p)) console.log('  ✔ Wrote .cox/project.json: commit it so teammates get this project when they clone.');
  } catch (err) {
    console.error(`  Couldn't write .cox/project.json: ${(err as Error).message}`);
  }
}
