import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ThemeName } from './screen.js';

/** Your `cox ui` preferences, kept for every project in ~/.cox/ui.json. */
export interface TuiPrefs {
  theme?: ThemeName;
}

export const prefsFile = () => path.join(process.env.COX_HOME ?? path.join(os.homedir(), '.cox'), 'ui.json');

export function loadPrefs(file = prefsFile()): TuiPrefs {
  try {
    const p = JSON.parse(fs.readFileSync(file, 'utf8')) as TuiPrefs;
    return p.theme === 'light' || p.theme === 'dark' ? { theme: p.theme } : {};
  } catch {
    return {};
  }
}

export function savePrefs(p: TuiPrefs, file = prefsFile()) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(p, null, 2) + '\n');
  } catch {
    /* a read-only home: the choice lasts for this session */
  }
}

/** COX_UI_THEME wins, then what you picked last time, then dark. */
export function initialTheme(env = process.env, prefs = loadPrefs()): ThemeName {
  const e = env.COX_UI_THEME?.toLowerCase();
  if (e === 'light' || e === 'dark') return e;
  return prefs.theme ?? 'dark';
}
