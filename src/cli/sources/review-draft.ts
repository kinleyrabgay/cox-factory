import type { PrReview, PrReviewComment, PrReviewEvent } from '../../shared/types/index.js';

/**
 * A PR review draft as one editable text file, so the whole review (verdict, summary, findings,
 * notes) can be changed in $EDITOR without the web UI. `draftToText` and `textToDraft` round-trip.
 */

const EVENT_WORD: Record<PrReviewEvent, string> = { COMMENT: 'comment', REQUEST_CHANGES: 'request-changes', APPROVE: 'approve' };
const WORD_EVENT: Record<string, PrReviewEvent> = { comment: 'COMMENT', 'request-changes': 'REQUEST_CHANGES', approve: 'APPROVE' };
const SEVERITIES = ['blocker', 'major', 'minor', 'nit'] as const;

const FINDING = /^### \[(blocker|major|minor|nit)\] (.+?):(\d+)(?: #([\w-]+))?\s*$/;
const SECTION = /^## (Summary|Findings|General notes)\s*$/;

/** The review as text: an event line, then Summary, Findings (one `###` block each) and General notes. */
export function draftToText(rev: PrReview): string {
  const out = [
    `<!-- Review of ${rev.repo}#${rev.number}: ${rev.title}`,
    '     Edit anything, save and close. Delete a finding block to drop it; add one with a',
    '     "### [severity] path:line" heading (severity: blocker, major, minor, nit). -->',
    '',
    `event: ${EVENT_WORD[rev.suggestedEvent]}   <!-- comment | request-changes | approve -->`,
    '',
    '## Summary',
    '',
    rev.summary.trim(),
    '',
    '## Findings',
    '',
  ];
  for (const c of rev.comments) out.push(`### [${c.severity}] ${c.path}:${c.line} #${c.id}`, '', c.body.trim(), '');
  out.push('## General notes', '', ...rev.general.map((g) => `- ${g.replace(/\n/g, ' ')}`), '');
  return out.join('\n');
}

export interface DraftPatch {
  summary: string;
  suggestedEvent: PrReviewEvent;
  comments: PrReviewComment[];
  general: string[];
}

/**
 * Parse edited text back into a draft. Findings keep their id and side when their `#id` is kept;
 * changed or new ones are marked as written by the human. Throws with the line number on bad input.
 */
export function textToDraft(text: string, rev: PrReview): DraftPatch {
  const lines = text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, '')).split('\n');
  let event: PrReviewEvent = rev.suggestedEvent;
  let section: 'head' | 'Summary' | 'Findings' | 'General notes' = 'head';
  const summary: string[] = [];
  const general: string[] = [];
  const blocks: { severity: PrReviewComment['severity']; path: string; line: number; id?: string; body: string[] }[] = [];

  lines.forEach((raw, i) => {
    const line = raw.replace(/\s+$/, '');
    const sec = SECTION.exec(line);
    if (sec) {
      section = sec[1] as typeof section;
      return;
    }
    if (section === 'head') {
      const m = /^event:\s*([\w-]+)/i.exec(line.trim());
      if (m) {
        const e = WORD_EVENT[m[1]!.toLowerCase()];
        if (!e) throw new Error(`Line ${i + 1}: event must be comment, request-changes or approve (got "${m[1]}").`);
        event = e;
      }
      return;
    }
    if (section === 'Summary') return void summary.push(raw);
    if (section === 'General notes') {
      const m = /^\s*[-*]\s+(.+)$/.exec(line);
      if (m) general.push(m[1]!.trim());
      return;
    }
    const f = FINDING.exec(line);
    if (f) return void blocks.push({ severity: f[1] as PrReviewComment['severity'], path: f[2]!.trim(), line: Number(f[3]), id: f[4], body: [] });
    if (/^### \[/.test(line)) throw new Error(`Line ${i + 1}: a finding heading is "### [${SEVERITIES.join('|')}] path:line" (got "${line}").`);
    blocks.at(-1)?.body.push(raw);
  });

  const byId = new Map(rev.comments.map((c) => [c.id, c]));
  const comments = blocks.map((b, k): PrReviewComment => {
    const body = b.body.join('\n').trim();
    if (!body) throw new Error(`Finding ${k + 1} (${b.path}:${b.line}) has no text.`);
    const old = b.id ? byId.get(b.id) : undefined;
    const same = old && old.body.trim() === body && old.severity === b.severity && old.path === b.path && old.line === b.line;
    return {
      id: old?.id ?? `h${Date.now().toString(36)}${k}`,
      path: b.path,
      line: b.line,
      side: old?.side ?? 'RIGHT',
      body,
      severity: b.severity,
      author: same ? old.author : 'human',
    };
  });
  return { summary: summary.join('\n').trim(), suggestedEvent: event, comments, general };
}

/** What changed, in one line ("2 findings dropped, summary edited"), or '' when nothing did. */
export function describeChanges(rev: PrReview, p: DraftPatch): string {
  const parts: string[] = [];
  if (p.suggestedEvent !== rev.suggestedEvent) parts.push(`event ${EVENT_WORD[p.suggestedEvent]}`);
  if (p.summary !== rev.summary.trim()) parts.push('summary edited');
  const kept = new Set(p.comments.map((c) => c.id));
  const dropped = rev.comments.filter((c) => !kept.has(c.id)).length;
  const added = p.comments.filter((c) => !rev.comments.some((o) => o.id === c.id)).length;
  const edited = p.comments.filter((c) => {
    const o = rev.comments.find((x) => x.id === c.id);
    return o && (o.body.trim() !== c.body || o.severity !== c.severity || o.path !== c.path || o.line !== c.line);
  }).length;
  if (dropped) parts.push(`${dropped} finding${dropped > 1 ? 's' : ''} dropped`);
  if (added) parts.push(`${added} added`);
  if (edited) parts.push(`${edited} edited`);
  if (JSON.stringify(p.general) !== JSON.stringify(rev.general)) parts.push('notes edited');
  return parts.join(', ');
}
