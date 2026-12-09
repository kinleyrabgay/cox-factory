import fs from 'node:fs';
import path from 'node:path';

/** Keep an unreadable file next to itself so the next write can't wipe it. */
export function setAsideCorrupt(file: string, err: unknown) {
  const copy = `${file}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  try {
    fs.copyFileSync(file, copy);
    console.warn(`Could not read ${file} (${err instanceof Error ? err.message : String(err)}); kept a copy at ${copy}.`);
  } catch {
    console.warn(`Could not read ${file} (${err instanceof Error ? err.message : String(err)}).`);
  }
}

export function readJson<T>(file: string, fallback: T): T {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return fallback;
  }
  try {
    return JSON.parse(text) as T;
  } catch (err) {
    setAsideCorrupt(file, err);
    return fallback;
  }
}

export function writeJson(file: string, value: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n');
  fs.renameSync(tmp, file);
}
