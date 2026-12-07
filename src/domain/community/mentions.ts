/**
 * @username mentions in Community (December 2026, migration 0047). The pattern is the server's
 * own (`forum_mentions_in`): a name of 3 to 20 letters, digits, dots or underscores that starts
 * and ends with a letter or digit, after the start of the text or a character that cannot be
 * part of a name or an email. The server decides who is told; this only draws links and helps
 * the composer.
 */
const NAME = '[a-zA-Z0-9][a-zA-Z0-9._]{1,18}[a-zA-Z0-9]';
const MENTION = new RegExp(`(^|[^a-zA-Z0-9._@])@(${NAME})`, 'g');

export type Segment = { text: string } | { mention: string };

/** Text split into plain runs and mentions (lower-case names), in order. */
export function splitMentions(text: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(MENTION)) {
    const name = m[2]!;
    if (/[._]{2}/.test(name)) continue;
    const at = m.index! + m[1]!.length;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ mention: name.toLowerCase() });
    last = at + 1 + name.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/**
 * The name being typed right before the caret ("@ra" gives { start, query: 'ra' }), or null.
 * An empty query (just "@") counts, so the list can open at once.
 */
export function activeMention(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = /(^|[^a-zA-Z0-9._@])@([a-zA-Z0-9._]{0,20})$/.exec(before);
  if (!m) return null;
  return { start: before.length - m[2]!.length - 1, query: m[2]!.toLowerCase() };
}

/** Puts "@username " in place of what was typed, and where the caret goes after it. */
export function insertMention(
  text: string,
  at: { start: number },
  caret: number,
  username: string,
): { text: string; caret: number } {
  const after = text.slice(caret).replace(/^[a-zA-Z0-9._]*/, '');
  const add = `@${username}${/^\s/.test(after) ? '' : ' '}`;
  return { text: text.slice(0, at.start) + add + after, caret: at.start + add.length };
}
