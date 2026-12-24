/** @mention helpers for the comment box. Mentions are written as `@Full Name` in the body. */

export interface ActiveMention {
  /** Index of the `@`. */
  start: number;
  query: string;
}

export interface Mentionable {
  userId: string;
  name: string;
}

/** The mention being typed at the caret, if any: an `@` at a word start and what follows it, spaces included (full names). */
export function activeMention(text: string, caret: number): ActiveMention | null {
  const match = /(^|\s)@((?:[^\s@][^@\n]*)?)$/.exec(text.slice(0, caret));
  return match ? { start: caret - match[2].length - 1, query: match[2] } : null;
}

/** Replaces the typed `@query` with `@Name ` and returns the new text and caret. */
export function insertMention(text: string, mention: ActiveMention, name: string): { text: string; caret: number } {
  const inserted = `@${name} `;
  const end = mention.start + 1 + mention.query.length;
  return { text: text.slice(0, mention.start) + inserted + text.slice(end), caret: mention.start + inserted.length };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches `@Name` only as a whole name, so `@Ann` does not match inside `@Anna`. Longest names first. */
function mentionPattern(names: readonly string[]): RegExp | null {
  const sorted = [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length);
  return sorted.length ? new RegExp(`@(${sorted.map(escapeRegExp).join('|')})(?![\\w])`, 'g') : null;
}

/** Ids of the people whose `@Name` appears in the body. */
export function mentionedUserIds(body: string, people: readonly Mentionable[]): string[] {
  const pattern = mentionPattern(people.map((p) => p.name));
  if (!pattern) return [];
  const names = new Set([...body.matchAll(pattern)].map((match) => match[1]));
  return [...new Set(people.filter((p) => names.has(p.name)).map((p) => p.userId))];
}

/** Splits a body into plain text and `@Name` parts, for highlighting mentions. */
export function splitMentions(body: string, names: readonly string[]): Array<{ text: string; mention: boolean }> {
  const pattern = mentionPattern(names);
  if (!pattern) return [{ text: body, mention: false }];
  const parts: Array<{ text: string; mention: boolean }> = [];
  let last = 0;
  for (const match of body.matchAll(pattern)) {
    if (match.index > last) parts.push({ text: body.slice(last, match.index), mention: false });
    parts.push({ text: match[0], mention: true });
    last = match.index + match[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last), mention: false });
  return parts;
}
