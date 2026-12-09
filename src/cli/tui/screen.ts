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
  /** Clicks and the wheel, reported as SGR sequences (ESC [ < b ; x ; y M). */
  mouseOn: `${ESC}?1000h${ESC}?1006h`,
  mouseOff: `${ESC}?1000l${ESC}?1006l`,
  /** Pasted text arrives between ESC [ 200 ~ and ESC [ 201 ~ instead of as keystrokes. */
  pasteOn: `${ESC}?2004h`,
  pasteOff: `${ESC}?2004l`,
};

/**
 * Make `s` clickable: a click on it acts like pressing `key` (one character; '\t' for Tab, '\r' for Enter).
 * The markers are zero-width escape codes the canvas turns into hit areas; terminals never see them.
 */
export const clickable = (key: string, s: string) => `${ESC}${key.codePointAt(0)};7771z${s}${ESC}7770z`;

/** One clickable area on the canvas. */
export interface Hit {
  x: number;
  y: number;
  w: number;
  key: string;
}

const DARK = {
  bg: '#0B0F14',
  panel: '#0E141B',
  raised: '#131C27',
  sel: '#13262B',
  tabSel: '#16323A',
  warnBg: '#17140B',
  border: '#1C2633',
  borderStrong: '#243040',
  focus: '#2B5D58',
  warnBorder: '#8A6A2A',
  text: '#E6EDF3',
  soft: '#B4BFCC',
  dim: '#8B98A9',
  faint: '#3A4656',
  teal: '#2DD4BF',
  tealBright: '#5EEAD4',
  amber: '#F5B041',
  green: '#4ADE80',
  red: '#F87171',
  blue: '#7AB8FF',
  purple: '#C4A7FF',
  skill: '#6F9BD1',
};
export type ThemeKey = keyof typeof DARK;
export type ThemeName = 'dark' | 'light';

const LIGHT: Record<ThemeKey, string> = {
  bg: '#F7F8FA',
  panel: '#EDF0F4',
  raised: '#FFFFFF',
  sel: '#DCF1EE',
  tabSel: '#CDEDE8',
  warnBg: '#FFF5DE',
  border: '#D5DBE2',
  borderStrong: '#BFC8D2',
  focus: '#6DB6AC',
  warnBorder: '#D9A441',
  text: '#16202B',
  soft: '#384554',
  dim: '#5B6878',
  faint: '#A9B3BE',
  teal: '#0E8174',
  tealBright: '#0A6B60',
  amber: '#9A5B00',
  green: '#1B7D45',
  red: '#C0392B',
  blue: '#2459A8',
  purple: '#6E44C2',
  skill: '#3A64A6',
};

/** The Cox mark's own colours: the same in both themes, like the real logo. */
export const BRAND = { tile: '#0F172A', ring: '#F8FAFC', dot: '#2DD4BF' } as const;

/** The mark as text: a white C opening onto the teal dot, set on the navy tile. */
export function logoCells(cv: Canvas, x: number, y: number): number {
  cv.text(x, y, ' ', 1, BRAND.tile);
  cv.text(x + 1, y, `\x1b[1m${fg(BRAND.ring)('C')}`, 1, BRAND.tile);
  cv.text(x + 2, y, fg(BRAND.dot)('●'), 1, BRAND.tile);
  cv.text(x + 3, y, ' ', 1, BRAND.tile);
  return 4;
}

/** The larger mark for the help screen (three rows of block characters). */
export function bigLogo(cv: Canvas, x: number, y: number) {
  const rows = [' ▄▀▀▀▄  ', ' █   ● ', ' ▀▄▄▄▀  '];
  rows.forEach((r, i) => {
    const w = width(r);
    cv.fill(x, y + i, w + 1, 1, BRAND.tile);
    cv.text(x, y + i, r.replace('●', fg(BRAND.dot)('●')).replace(/[▄▀█]+/g, (m) => fg(BRAND.ring)(m)), w + 1, BRAND.tile);
  });
}

/** The cox ui palette. Every colour the terminal UI uses comes from here; `setTheme` swaps it. */
export const THEME: Record<ThemeKey, string> = { ...DARK };
let current: ThemeName = 'dark';
export function setTheme(name: ThemeName) {
  current = name;
  Object.assign(THEME, name === 'light' ? LIGHT : DARK);
}
export const themeName = () => current;

const noColor = () => !!process.env.NO_COLOR;
/** 24-bit colour when the terminal says so; otherwise the nearest of the 256-colour palette. */
const truecolor = () => /truecolor|24bit/i.test(process.env.COLORTERM ?? '') || /iTerm|WezTerm|ghostty|vscode/i.test(process.env.TERM_PROGRAM ?? '');

/** `#RRGGBB` → an SGR colour parameter (38;… or 48;…). */
export function sgrColor(hex: string, layer: 'fg' | 'bg'): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const base = layer === 'fg' ? 38 : 48;
  if (truecolor()) return `${base};2;${r};${g};${b}`;
  return `${base};5;${rgbTo256(r, g, b)}`;
}

/** Nearest xterm-256 index for an RGB colour (6×6×6 cube or the grey ramp). */
export function rgbTo256(r: number, g: number, b: number): number {
  const steps = [0, 95, 135, 175, 215, 255];
  const idx = (v: number) => steps.reduce((best, s, i) => (Math.abs(s - v) < Math.abs(steps[best]! - v) ? i : best), 0);
  const [ri, gi, bi] = [idx(r), idx(g), idx(b)];
  const cube = 16 + 36 * ri + 6 * gi + bi;
  const cubeErr = (steps[ri]! - r) ** 2 + (steps[gi]! - g) ** 2 + (steps[bi]! - b) ** 2;
  const grey = Math.round(((r + g + b) / 3 - 8) / 10);
  const gi2 = Math.max(0, Math.min(23, grey));
  const gv = 8 + gi2 * 10;
  const greyErr = (gv - r) ** 2 + (gv - g) ** 2 + (gv - b) ** 2;
  return greyErr < cubeErr ? 232 + gi2 : cube;
}

/** Colour helpers. Turned into no-ops when NO_COLOR is set. Theme colours are looked up when used. */
const wrap = (open: string, close: string) => (s: string) => (noColor() ? s : `${ESC}${open}m${s}${ESC}${close}m`);
/** Foreground colour: a theme key ('teal') or a `#RRGGBB` hex. */
export const fg = (color: ThemeKey | string) => (s: string) => {
  if (noColor()) return s;
  const hex = color.startsWith('#') ? color : THEME[color as ThemeKey];
  return `${ESC}${sgrColor(hex, 'fg')}m${s}${ESC}39m`;
};
export const c = {
  bold: wrap('1', '22'),
  dim: wrap('2', '22'),
  inverse: wrap('7', '27'),
  red: fg('red'),
  green: fg('green'),
  yellow: fg('amber'),
  blue: fg('blue'),
  magenta: fg('purple'),
  cyan: fg('teal'),
  gray: fg('dim'),
  soft: fg('soft'),
  text: fg('text'),
  faint: fg('faint'),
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

// ── canvas ───────────────────────────────────────────────────────────────────

interface Cell {
  ch: string;
  /** SGR foreground parameter ('' = default). */
  fg: string;
  /** Background colour (hex). */
  bg: string;
  bold: boolean;
}

/** Read the SGR codes our helpers emit, so styled strings can be laid onto the canvas. */
function applySgr(params: string, st: { fg: string; bold: boolean }) {
  const p = params === '' ? ['0'] : params.split(';');
  for (let i = 0; i < p.length; i++) {
    const n = Number(p[i]);
    if (n === 0) {
      st.fg = '';
      st.bold = false;
    } else if (n === 1) st.bold = true;
    else if (n === 22) st.bold = false;
    else if (n === 39) st.fg = '';
    else if ((n >= 30 && n <= 37) || (n >= 90 && n <= 97)) st.fg = String(n);
    else if (n === 38 && p[i + 1] === '2') {
      st.fg = p.slice(i, i + 5).join(';');
      i += 4;
    } else if (n === 38 && p[i + 1] === '5') {
      st.fg = p.slice(i, i + 3).join(';');
      i += 2;
    }
  }
}

/**
 * A grid of cells the size of the terminal. Views draw styled text and boxes into it; `render()`
 * turns it into one frame with the fewest colour changes. Backgrounds are painted, so the UI looks
 * the same on light and dark terminal themes.
 */
export class Canvas {
  readonly cells: Cell[][];
  /** Areas made with `clickable()`, in drawing order (later ones sit on top). */
  readonly hits: Hit[] = [];
  constructor(
    readonly w: number,
    readonly h: number,
    bg: string = THEME.bg,
  ) {
    this.cells = Array.from({ length: h }, () => Array.from({ length: w }, () => ({ ch: ' ', fg: '', bg, bold: false })));
  }

  fill(x: number, y: number, w: number, h: number, bg: string) {
    for (let r = Math.max(0, y); r < Math.min(this.h, y + h); r++)
      for (let col = Math.max(0, x); col < Math.min(this.w, x + w); col++) this.cells[r]![col] = { ch: ' ', fg: '', bg, bold: false };
  }

  /** Write a styled string at (x, y), at most `max` columns (ellipsis when cut). Returns the columns used. */
  text(x: number, y: number, s: string, max = this.w - x, bg?: string): number {
    if (y < 0 || y >= this.h || max <= 0) return 0;
    const st = { fg: '', bold: false };
    const cut = width(s) > max;
    let col = x;
    let i = 0;
    const limit = x + max - (cut ? 1 : 0);
    let region: { key: string; start: number } | null = null;
    const close = () => {
      if (region && col > region.start) this.hits.push({ x: region.start, y, w: col - region.start, key: region.key });
      region = null;
    };
    while (i < s.length) {
      if (s[i] === '\x1b') {
        const m = /^\x1b\[([0-9;?]*)([A-Za-z])/.exec(s.slice(i));
        if (m) {
          if (m[2] === 'm') applySgr(m[1]!, st);
          else if (m[2] === 'z') {
            const [a, b] = m[1]!.split(';');
            if (a === '7770') close();
            else if (b === '7771') {
              close();
              region = { key: String.fromCodePoint(Number(a)), start: col };
            }
          }
          i += m[0].length;
          continue;
        }
      }
      const ch = String.fromCodePoint(s.codePointAt(i)!);
      i += ch.length;
      const cw = cpWidth(ch.codePointAt(0)!);
      if (cw === 0) continue;
      if (col + cw > limit) break;
      this.put(col, y, ch, st.fg, st.bold, bg);
      if (cw === 2) this.put(col + 1, y, '', st.fg, st.bold, bg);
      col += cw;
    }
    if (cut && col < x + max) {
      this.put(col, y, '…', st.fg, st.bold, bg);
      col++;
    }
    close();
    return col - x;
  }

  /** Text right-aligned so it ends at column `right` (exclusive). */
  textRight(right: number, y: number, s: string, bg?: string): number {
    const w = width(s);
    return this.text(right - w, y, s, w, bg);
  }

  private put(x: number, y: number, ch: string, fgc: string, bold: boolean, bg?: string) {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return;
    const cell = this.cells[y]![x]!;
    this.cells[y]![x] = { ch, fg: fgc, bg: bg ?? cell.bg, bold };
  }

  /**
   * A rounded box with its title set into the top border (`╭─ Title ─── right ─╮`).
   * The inside is painted `bg`. Returns the inner rectangle.
   */
  box(x: number, y: number, w: number, h: number, o: { title?: string; right?: string; border?: string; bg?: string } = {}) {
    const bg = o.bg ?? THEME.bg;
    const line = (s: string) => fg(o.border ?? THEME.border)(s);
    this.fill(x, y, w, h, bg);
    if (w < 2 || h < 2) return { x, y, w: 0, h: 0 };
    this.text(x, y, line('╭' + '─'.repeat(w - 2) + '╮'), w, bg);
    for (let r = 1; r < h - 1; r++) {
      this.text(x, y + r, line('│'), 1, bg);
      this.text(x + w - 1, y + r, line('│'), 1, bg);
    }
    this.text(x, y + h - 1, line('╰' + '─'.repeat(w - 2) + '╯'), w, bg);
    const room = w - 6;
    if (o.right && room > 8) {
      const r = ` ${o.right} `;
      const rw = Math.min(width(r), Math.floor(room / 2));
      this.text(x + w - 2 - rw, y, r, rw, bg);
    }
    if (o.title && room > 2) {
      const used = o.right ? Math.min(width(` ${o.right} `), Math.floor(room / 2)) + 1 : 0;
      this.text(x + 2, y, ` ${o.title} `, Math.max(0, room - used), bg);
    }
    return { x: x + 2, y: y + 1, w: w - 4, h: h - 2 };
  }

  /** The frame: every row, positioned, with colour codes only where the style changes. */
  render(): string {
    const plain = noColor();
    let out = '';
    for (let r = 0; r < this.h; r++) {
      out += `\x1b[${r + 1};1H`;
      let cur = '';
      for (const cell of this.cells[r]!) {
        if (cell.ch === '') continue;
        if (!plain) {
          // Uncoloured text gets the theme's text colour, never the terminal's default (black on light themes).
          const style = `0;${cell.bold ? '1;' : ''}${cell.fg || sgrColor(THEME.text, 'fg')};${sgrColor(cell.bg, 'bg')}`;
          if (style !== cur) {
            out += `\x1b[${style}m`;
            cur = style;
          }
        }
        out += cell.ch;
      }
      if (!plain) out += '\x1b[0m';
    }
    return out;
  }

  /** The clickable key at a cell, if any (the last drawn wins). */
  hitAt(x: number, y: number): string | undefined {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i]!;
      if (y === h.y && x >= h.x && x < h.x + h.w) return h.key;
    }
    return undefined;
  }

  /** The canvas as plain text, one string per row (tests). */
  lines(): string[] {
    return this.cells.map((row) => row.map((cell) => cell.ch).join(''));
  }
}
