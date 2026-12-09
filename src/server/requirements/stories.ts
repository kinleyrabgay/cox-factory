/**
 * Stories inside a requirements pack: parsing them out (to publish each as a board card), and the
 * Story Reviewer's loop (review → the analyst revises → re-review, at most two rounds).
 */

export interface ParsedStory {
  /** "US-1" */
  id: string;
  title: string;
  /** The story's markdown: the As a / I want / so that line, acceptance criteria and anything under it. */
  body: string;
}

/** `### US-1 Title` sections under `## User stories` (any heading level 3, until the next ## or ###). */
export function parseStories(md: string): ParsedStory[] {
  const out: ParsedStory[] = [];
  const lines = md.split('\n');
  let cur: { id: string; title: string; lines: string[] } | null = null;
  const flush = () => {
    if (cur) out.push({ id: cur.id, title: cur.title, body: cur.lines.join('\n').trim() });
    cur = null;
  };
  for (const line of lines) {
    const h = /^###\s+(US-\d+)[\s:.–-]*(.*)$/i.exec(line);
    if (h) {
      flush();
      cur = { id: h[1]!.toUpperCase(), title: h[2]!.trim() || h[1]!.toUpperCase(), lines: [] };
      continue;
    }
    if (/^#{1,3}\s/.test(line)) {
      flush();
      continue;
    }
    if (cur) (cur as { lines: string[] }).lines.push(line);
  }
  flush();
  return out;
}

export type StoryVerdict = 'ready' | 'not ready' | 'unknown';

/** The reviewer's overall verdict: "not ready" if any story is, "ready" if all are. */
export function verdictOf(report: string): StoryVerdict {
  const verdicts = [...report.matchAll(/Verdict:\s*\**\s*(ready|not ready)/gi)].map((m) => m[1]!.toLowerCase());
  if (!verdicts.length) return 'unknown';
  return verdicts.includes('not ready') ? 'not ready' : 'ready';
}

const fence = (s: string) => `\`\`\`\`markdown\n${s.trim()}\n\`\`\`\``;

export function storyReviewPrompt(idea: string, pack: string, round: number, previous?: string): string {
  return [
    `# Story review, round ${round}`,
    `The request the stories came from:`,
    fence(idea),
    `The requirements pack (its stories are under "User stories"):`,
    fence(pack),
    previous ? `## Your previous report\n${fence(previous)}\nFirst mark each earlier finding fixed / not fixed / no longer applies, then look for new problems only in what changed.` : '',
    `## Your job`,
    `Review every story with the \`story-review\` skill (load it with the Skill tool) and the project's story rules in \`.cox/blueprint/blueprint.yaml\`, \`PRODUCT.md\` and \`GLOSSARY.md\`. Never rewrite a story: say what is wrong and how to fix it in one sentence.`,
    `## Answer: one block per story, in this shape, nothing else`,
    fence('Story:   US-1 <title>\nVerdict: ready | not ready\nFindings:\n  F1 [blocker|major|minor] <STORY-n | INVEST letter | request> — what is wrong. Fix: <one sentence>.\nOpen questions for the person: <or "none">'),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function reviseStoriesPrompt(idea: string, pack: string, review: string): string {
  return [
    `# Revise the requirements pack`,
    `The request:`,
    fence(idea),
    `Your pack:`,
    fence(pack),
    `The Story Reviewer's report:`,
    fence(review),
    `## Your job`,
    `Fix every blocker and major finding in the stories (keep the US numbers). A finding you disagree with stays as it is, with one line under "Open questions" saying why. Questions only the person can answer go under "Open questions".`,
    `Answer with the whole revised pack in the same shape (markdown, starting with "## Problem"), nothing before it.`,
  ].join('\n\n');
}
