/** Minimal ANSI terminal toolkit for `cox ui`: no dependencies, one full redraw per frame. */

const ESC = '\x1b[';

export const ansi = {
  altOn: '\x1b[?1049h',
  altOff: '\x1b[?1049l',
  hide: `${ESC}?25l`,
  show: `${ESC}?25h`,
  home: `${ESC}H`,
  clearLine: `${ESC}2K`,
  clear: `${ESC}2J`,
  move: (row: number, col: number) => `${ESC}${row + 1};${col + 1}H`,
};

/** Colour helpers. Turned into no-ops when NO_COLOR is set. */
const wrap = (open: string, close: string) => (s: string) => (process.env.NO_COLOR ? s : `${ESC}${open}m${s}${ESC}${close}m`);
export const c = {
  bold: wrap('1', '22'),
  dim: wrap('2', '22'),
  inverse: wrap('7', '27'),
  red: wrap('31', '39'),
  green: wrap('32', '39'),
  yellow: wrap('33', '39'),
  blue: wrap('34', '39'),
  magenta: wrap('35', '39'),
  cyan: wrap('36', '39'),
  gray: wrap('90', '39'),
};

const ANSI_RE = /\x1b\[[0-9;?]*[A-Za-z]/g;
export const stripAnsi = (s: string) => s.replace(ANSI_RE, '');

/** Columns one code point takes: 0 for combining/zero-width, 2 for wide (CJK, most emoji), else 1. */
function cpWidth(cp: number): number {
  if (cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0x300 && cp <= 0x36f)) return 0;
  if (cp < 0x1100) return 1;
  if (
    cp <= 0x115f ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  )
    return 2;
  return 1;
}

/** Display width of a string, ignoring ANSI codes. */
export function width(s: string): number {
  let w = 0;
  for (const ch of stripAnsi(s)) w += cpWidth(ch.codePointAt(0)!);
  return w;
}

/**
 * Cut `s` to at most `n` columns (ANSI codes kept, an ellipsis when cut) and pad it to exactly `n`.
 * A reset is appended when the cut dropped a closing code.
 */
export function fit(s: string, n: number): string {
  if (n <= 0) return '';
  if (width(s) <= n) return s + ' '.repeat(n - width(s));
  let out = '';
  let w = 0;
  let i = 0;
  while (i < s.length) {
    if (s[i] === '\x1b') {
      const m = /^\x1b\[[0-9;?]*[A-Za-z]/.exec(s.slice(i));
      if (m) {
        out += m[0];
        i += m[0].length;
        continue;
      }
    }
    const ch = String.fromCodePoint(s.codePointAt(i)!);
    const cw = cpWidth(ch.codePointAt(0)!);
    if (w + cw > n - 1) break;
    out += ch;
    w += cw;
    i += ch.length;
  }
  out += '…';
  w += 1;
  return `${out}${process.env.NO_COLOR ? '' : '\x1b[0m'}${' '.repeat(Math.max(0, n - w))}`;
}

/** Word-wrap plain text to `n` columns (ANSI-free input; long words are hard-cut). */
export function wrapText(text: string, n: number): string[] {
  if (n <= 0) return [];
  const out: string[] = [];
  for (const para of text.replace(/\r/g, '').split('\n')) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      if (width(line + word) <= n) {
        line += word;
        continue;
      }
      if (line.trim()) out.push(line.trimEnd());
      line = word.trimStart();
      while (width(line) > n) {
        out.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    if (line.trim()) out.push(line.trimEnd());
  }
  return out;
}

/** Lines `[top, top+h)` of `lines`, keeping `cursor` in view; returns the new top. */
export function scrollTo(top: number, cursor: number, h: number, total: number): number {
  if (h <= 0) return 0;
  let t = top;
  if (cursor < t) t = cursor;
  if (cursor >= t + h) t = cursor - h + 1;
  return Math.max(0, Math.min(t, Math.max(0, total - h)));
}
