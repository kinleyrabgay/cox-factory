/** Markdown → one line of plain text, for OS notifications and toasts. */
export function plainText(md: string, max = 180): string {
  const text = md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*\|.*\|\s*$/gm, ' ') // tables
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links/images → their text
    .replace(/^\s*(?:#{1,6}|>)+\s*/gm, '')
    .replace(/(\*{1,3}|~~)(?=\S)([^\n]*?\S)\1/g, '$2')
    .replace(/(?<![\w])(_{1,3})(?=\S)([^\n]*?\S)\1(?![\w])/g, '$2')
    .replace(/`/g, '')
    .replace(/^\s*[-+]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

/**
 * A bot's avatar as letters: its `avatar` when that is 1–3 letters or digits ("TL", "QA"),
 * else the initials of its name ("Team Lead" → "TL", "Planner" → "P"). Emoji avatars from
 * older setups fall back to initials too, so every avatar reads the same everywhere.
 */
export function botInitials(bot: { name: string; avatar?: string }): string {
  const a = bot.avatar?.trim() ?? '';
  if (/^[A-Za-z0-9]{1,3}$/.test(a)) return a.toUpperCase();
  const words = bot.name.trim().split(/[\s_-]+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return /^[A-Z0-9]{2,3}$/.test(words[0]!) ? words[0]! : words[0]!.charAt(0).toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}
