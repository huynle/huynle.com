/**
 * Day logs on a page: append a dated entry to the page's Logs section, in the format the legacy pages use:
 *
 *   ## Logs
 *   ### Sat 11/02/2024
 *   - started working
 *
 * - The Logs section is the first heading `Log` or `Logs` (any level, outside code fences); it ends at the next
 *   heading of the same or a higher level. Missing → `## Logs` is appended at the end of the body.
 * - Day headings are `Ddd MM/DD/YYYY`, one level below the Logs heading (or the level the page already uses), in
 *   chronological order, newest at the bottom. A date that already has a heading gets the new lines at the end of its
 *   block; a new date goes before the first later day (normally: at the end of the section).
 * - Style follows the page: the latest day heading decides whether a blank line goes before/after a new heading, and
 *   the last top-level bullet (of that day, else of the section) decides the marker (`-` by default).
 * - Text: each non-blank line becomes a bullet unless it already starts with a list marker or is indented.
 * - Nothing outside the Logs section changes; line endings (`\n`/`\r\n`) and the trailing newline are kept.
 * - The same lines already under that day → no change (`unchanged: true`).
 *
 * The default day is today in America/Denver (Huy's timezone), not UTC.
 */

export const TIME_ZONE = 'America/Denver';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOGS_HEADING = /^(#{1,6})[ \t]+Logs?[ \t]*$/;
const HEADING = /^(#{1,6})[ \t]+\S/;
const DAY_HEADING = /^(#{1,6})[ \t]+(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)[ \t]+(\d{2})\/(\d{2})\/(\d{4})[ \t]*$/;
const FENCE = /^[ \t]{0,3}(```|~~~)/;
const LIST_ITEM = /^([-*+]|\d+[.)])(?:[ \t]|$)/;

/** The calendar day (YYYY-MM-DD) of `when` in America/Denver. */
export function denverDay(when: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(when);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function checkDay(day: string): string {
  const m = day.match(ISO_DAY);
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!m || !d || d.toISOString().slice(0, 10) !== day) throw new Error(`date must be a real day as YYYY-MM-DD`);
  return day;
}

/** `2024-11-02` → `Sat 11/02/2024`. */
export function dayHeading(day: string): string {
  const [y, m, d] = checkDay(day).split('-');
  return `${WEEKDAYS[new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay()]} ${m}/${d}/${y}`;
}

type Line = { text: string; heading?: number; day?: string };

/** Lines with heading levels and day dates, ignoring anything inside code fences. */
function scan(lines: string[]): Line[] {
  let fence: string | null = null;
  return lines.map((text) => {
    const f = text.match(FENCE);
    if (fence) {
      if (f && f[1] === fence) fence = null;
      return { text };
    }
    if (f) {
      fence = f[1];
      return { text };
    }
    const h = text.match(HEADING);
    if (!h) return { text };
    const d = text.match(DAY_HEADING);
    return { text, heading: h[1].length, day: d ? `${d[4]}-${d[2]}-${d[3]}` : undefined };
  });
}

const blank = (s: string | undefined) => s !== undefined && s.trim() === '';
/** Index after the last non-blank line in [from, to), or `from` when all are blank. */
function endOfContent(lines: string[], from: number, to: number): number {
  let i = to;
  while (i > from && blank(lines[i - 1])) i--;
  return i;
}
function lastMarker(lines: string[], from: number, to: number): string | undefined {
  for (let i = to - 1; i >= from; i--) {
    const m = lines[i].match(/^([-*+])[ \t]/);
    if (m) return m[1];
  }
  return undefined;
}

export type DayLogResult = { body: string; added: string; unchanged: boolean };

export function addDayLog(body: string, date: Date | string, text: string): DayLogResult {
  const day = checkDay(typeof date === 'string' ? date : denverDay(date));
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const trailing = body === '' || body.endsWith('\n');
  const lines = body === '' ? [] : body.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const input = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() !== '');
  if (input.length === 0) throw new Error('text is empty');

  const scanned = scan(lines);
  let start = scanned.findIndex((l) => l.heading !== undefined && LOGS_HEADING.test(l.text));
  if (start === -1) {
    // No Logs section: add one at the end, separated by a blank line.
    if (lines.length > 0 && !blank(lines[lines.length - 1])) lines.push('');
    lines.push('## Logs');
    scanned.splice(0, scanned.length, ...scan(lines));
    start = lines.length - 1;
  }
  const level = scanned[start].heading!;
  let end = scanned.findIndex((l, i) => i > start && l.heading !== undefined && l.heading <= level);
  if (end === -1) end = lines.length;

  const days = scanned.map((l, i) => ({ ...l, i })).filter((l) => l.i > start && l.i < end && l.day && l.heading! > level);
  const dayLevel = days.length ? days[days.length - 1].heading! : level + 1;
  const latest = days[days.length - 1];
  const bullets = (marker: string) => input.map((l) => (LIST_ITEM.test(l) || /^[ \t]/.test(l) ? l : `${marker} ${l}`));

  let at: number;
  let insert: string[];
  const same = days.find((d) => d.day === day);
  if (same) {
    const next = scanned.findIndex((l, i) => i > same.i && l.heading !== undefined);
    const blockEnd = next === -1 || next > end ? end : next;
    const block = lines.slice(same.i + 1, blockEnd);
    insert = bullets(lastMarker(lines, same.i + 1, blockEnd) ?? lastMarker(lines, start + 1, end) ?? '-');
    if (insert.every((l) => block.includes(l))) return { body, added: '', unchanged: true };
    at = endOfContent(lines, same.i, blockEnd);
  } else {
    const later = days.find((d) => d.day! > day);
    const limit = later ? later.i : end;
    at = endOfContent(lines, start, limit);
    const blankBefore = latest ? blank(lines[latest.i - 1]) : true;
    const blankAfter = latest ? blank(lines[latest.i + 1]) : false;
    const marker = lastMarker(lines, start + 1, end) ?? '-';
    insert = [
      ...(blankBefore ? [''] : []),
      `${'#'.repeat(dayLevel)} ${dayHeading(day)}`,
      ...(blankAfter ? [''] : []),
      ...bullets(marker),
    ];
  }

  const out = [...lines.slice(0, at), ...insert, ...lines.slice(at)];
  const added = insert.filter((l, i) => !(i === 0 && l === '')).join('\n');
  let result = out.join(eol);
  if (trailing && result !== '') result += eol;
  return { body: result, added, unchanged: false };
}

/** 32-bit FNV-1a over UTF-16 code units, as 8 hex digits: a checksum any JS runtime can recompute in a few lines. */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * `after` as one insertion into `before`: `before.slice(0, offset) + insert + before.slice(offset) === after`.
 * addDayLog only ever inserts, so this always exists; anything else throws.
 */
export function asInsertion(before: string, after: string): { offset: number; insert: string } {
  let offset = 0;
  while (offset < before.length && before[offset] === after[offset]) offset++;
  const insert = after.slice(offset, offset + after.length - before.length);
  if (before.slice(0, offset) + insert + before.slice(offset) !== after) throw new Error('the change is not a single insertion');
  return { offset, insert };
}

/** A small unified diff of one contiguous insertion (2 lines of context). */
export function insertionDiff(before: string, after: string): string {
  const split = (t: string) => t.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const a = split(before);
  const b = split(after);
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const ctxStart = Math.max(0, p - 2);
  const out = [`@@ -${ctxStart + 1} +${ctxStart + 1} @@`];
  for (let i = ctxStart; i < p; i++) out.push(` ${a[i]}`);
  for (let i = p; i < a.length - s; i++) out.push(`-${a[i]}`);
  for (let i = p; i < b.length - s; i++) out.push(`+${b[i]}`);
  for (let i = b.length - s; i < Math.min(b.length, b.length - s + 2); i++) out.push(` ${b[i]}`);
  return out.join('\n');
}
