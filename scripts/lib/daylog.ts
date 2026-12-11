/**
 * Day logs on a page: append a dated entry to the page's Logs section, in the format the legacy pages use:
 *
 *   ## Logs
 *   ### Sat 11/02/2024
 *   - started working
 *
 * - The Logs section is the first `Log`/`Logs` heading (ATX, closed ATX `## Logs ##`, or setext), outside code fences.
 *   It ends at the next heading (ATX or setext) of the same or a higher level. Missing → `## Logs` is appended.
 * - Day headings are `Ddd MM/DD/YYYY` (zero padding optional when matching), one level below the Logs heading (or the
 *   level the page already uses), oldest first. An existing day gets the new lines at the end of its block (only lines
 *   not already there); a new day goes before the first later day, normally at the end of the section.
 * - Blank lines around a new day heading follow the page's latest day. Bullets are always `- ` (Huy, 2026-12-11).
 * - Every input line is plain bullet text and can never become structure: a list marker is replaced by `- `, an
 *   indented line (not the first) becomes a nested `  - `, and a leading `#`, `>`, `<`, fence, list marker,
 *   thematic-break or setext-underline character is backslash-escaped.
 * - Nothing outside the Logs section changes. Every existing line keeps its own line ending; new lines take the
 *   ending of the line they follow (the most common ending when they follow an unterminated last line).
 * - Fences follow CommonMark: a closing fence uses the opening character, is at least as long, and has no info string.
 *   (Fences nested in list items may be indented, so any indentation is accepted.)
 *
 * The default day is today in America/Denver (Huy's timezone), not UTC.
 */

import { parseMarkdown, type MdNode } from './brain-export.ts';

export const TIME_ZONE = 'America/Denver';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ATX = /^ {0,3}(#{1,6})(?=[ \t]|$)(.*)$/;
const SETEXT_UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/;
const DAY_TEXT = /^(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)[ \t]+(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const LOGS_TEXT = /^logs?$/i;
const FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})(.*)$/;
const THEMATIC = /^([-*_=])(?:[ \t]*\1)*[ \t]*$/;
const LIST_START = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;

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
  if (!m || !d || d.toISOString().slice(0, 10) !== day) throw new Error('date must be a real day as YYYY-MM-DD');
  return day;
}

/** `2024-11-02` → `Sat 11/02/2024`. */
export function dayHeading(day: string): string {
  const [y, m, d] = checkDay(day).split('-');
  return `${WEEKDAYS[new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay()]} ${m}/${d}/${y}`;
}

// ─── Lines ──────────────────────────────────────────────────────────────────

type Line = { text: string; eol: string };

function splitLines(body: string): Line[] {
  if (body === '') return [];
  const parts = body.split(/(\r\n|\n)/);
  const lines: Line[] = [];
  for (let i = 0; i < parts.length; i += 2) lines.push({ text: parts[i], eol: parts[i + 1] ?? '' });
  if (lines.length > 1 && lines[lines.length - 1].text === '' && lines[lines.length - 1].eol === '') lines.pop();
  return lines;
}

const blank = (s: string | undefined) => s !== undefined && s.trim() === '';

type Info = { heading?: number; text?: string; underline?: boolean; code?: boolean };

/** Per line: ATX/setext heading level and text (on the heading's first line), setext underlines, fenced code. */
function scan(lines: string[]): Info[] {
  const info: Info[] = lines.map(() => ({}));
  let fence: { char: string; len: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i];
    if (fence) {
      info[i].code = true;
      const close = t.match(/^[ \t]*(`{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) fence = null;
      continue;
    }
    const open = t.match(FENCE_OPEN);
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
      fence = { char: open[1][0], len: open[1].length };
      info[i].code = true;
      continue;
    }
    const atx = t.match(ATX);
    if (atx) {
      info[i].heading = atx[1].length;
      info[i].text = atx[2].replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim();
      continue;
    }
    const under = t.match(SETEXT_UNDERLINE);
    if (under && i > 0) {
      // A setext heading underlines a paragraph: the lines above, back to a blank line, a heading or a block start.
      let start = i;
      while (start > 0) {
        const prev = lines[start - 1];
        const pi = info[start - 1];
        if (blank(prev) || pi.code || pi.heading !== undefined || pi.underline || /^[ \t]/.test(prev) || LIST_START.test(prev) || /^ {0,3}>/.test(prev)) break;
        start--;
      }
      if (start < i) {
        info[start].heading = under[1][0] === '=' ? 1 : 2;
        info[start].text = lines.slice(start, i).map((l) => l.trim()).join(' ');
        info[i].underline = true;
      }
    }
  }
  return info;
}

function dayOf(text: string | undefined): string | undefined {
  const d = text?.match(DAY_TEXT);
  return d ? `${d[3]}-${d[1].padStart(2, '0')}-${d[2].padStart(2, '0')}` : undefined;
}

/** Index after the last non-blank line in [from, to), or `from` when all are blank. */
function endOfContent(lines: string[], from: number, to: number): number {
  let i = to;
  while (i > from && blank(lines[i - 1])) i--;
  return i;
}

// ─── Text → bullets ─────────────────────────────────────────────────────────

/**
 * Inline escaping outside code spans: every `<` except an autolink (`<https://…>`, `<mailto:…>`) and every `[^`
 * (no footnotes from logs). Existing backslash escapes and code spans are copied as written.
 */
function escapeInline(c: string): string {
  let out = '';
  for (let i = 0; i < c.length; ) {
    if (c[i] === '`') {
      let j = i;
      while (c[j] === '`') j++;
      const run = j - i;
      // A code span closes at the next backtick run of exactly the same length.
      let k = j;
      let close = -1;
      while (k < c.length) {
        if (c[k] !== '`') {
          k++;
          continue;
        }
        let e = k;
        while (c[e] === '`') e++;
        if (e - k === run) {
          close = e;
          break;
        }
        k = e;
      }
      if (close !== -1) {
        out += c.slice(i, close);
        i = close;
      } else {
        out += c.slice(i, j);
        i = j;
      }
      continue;
    }
    if (c[i] === '\\') {
      out += c.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (c[i] === '<') {
      const auto = c.slice(i).match(/^<(?:https?:\/\/[^\s<>]*|mailto:[^\s<>]+)>/i);
      out += auto ? auto[0] : '\\<';
      i += auto ? auto[0].length : 1;
      continue;
    }
    if (c.startsWith('[^', i)) {
      out += '\\[^';
      i += 2;
      continue;
    }
    out += c[i];
    i++;
  }
  return out;
}

/**
 * Plain bullet content: inline escaping, then a backslash before a leading character that would start a block
 * (heading, quote, fence, list marker, rule) or a leading `[` that doesn't open an inline link (link definitions,
 * task boxes). The structural allowlist (checkDayLogShape) is the real guard; this keeps ordinary text from tripping it.
 */
function plain(raw: string): string {
  const content = escapeInline(raw);
  if (content.startsWith('\\')) return content;
  if (/^\[/.test(content) && !/^\[[^\]]*\]\(/.test(content)) return `\\${content}`;
  if (/^(?:#|>|`{3}|~{3})/.test(content)) return `\\${content}`;
  if (/^\d{1,9}[.)](?:[ \t]|$)/.test(content)) return content.replace(/^(\d{1,9})([.)])/, '$1\\$2');
  if (/^[-*+](?:[ \t]|$)/.test(content)) return `\\${content}`;
  if (THEMATIC.test(content)) return `\\${content}`;
  return content;
}

/** Each non-blank line → `- text` (top level) or `  - text` (indented and not the first line). */
export function toBullets(text: string): string[] {
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '');
  const out: string[] = [];
  for (const raw of lines) {
    const nested = /^[ \t]/.test(raw) && out.length > 0;
    const trimmed = raw.trim();
    // A rule-like line (`---`, `* * *`) is kept whole (and escaped below); otherwise one list marker is dropped.
    const content = THEMATIC.test(trimmed) ? trimmed : trimmed.replace(/^[-*+](?:[ \t]+|$)/, '').trim();
    if (content === '') continue;
    out.push(`${nested ? '  - ' : '- '}${plain(content)}`);
  }
  return out;
}

// ─── addDayLog ──────────────────────────────────────────────────────────────

export type DayLogResult = { body: string; added: string; unchanged: boolean };

export function addDayLog(body: string, date: Date | string, text: string): DayLogResult {
  const day = checkDay(typeof date === 'string' ? date : denverDay(date));
  const bullets = toBullets(text);
  if (bullets.length === 0) throw new Error('text is empty');

  const lines = splitLines(body);
  const texts = lines.map((l) => l.text);
  const info = scan(texts);

  let insertAt: number;
  let insert: string[];
  let shape: ShapeExpectation = {};
  const start = info.findIndex((x, i) => x.heading !== undefined && LOGS_TEXT.test(x.text ?? '') && !info[i].code);
  if (start === -1) {
    insertAt = lines.length;
    insert = [...(lines.length > 0 && !blank(texts[texts.length - 1]) ? [''] : []), '## Logs', '', `### ${dayHeading(day)}`, ...bullets];
    shape = { logs: true, day: { depth: 3, text: dayHeading(day) } };
  } else {
    const level = info[start].heading!;
    let end = info.findIndex((x, i) => i > start && x.heading !== undefined && x.heading <= level);
    if (end === -1) end = lines.length;
    const days = info
      .map((x, i) => ({ ...x, i, day: dayOf(x.text) }))
      .filter((x) => x.i > start && x.i < end && x.day && x.heading! > level);
    const latest = days[days.length - 1];
    const same = days.find((d) => d.day === day);
    if (same) {
      const next = info.findIndex((x, i) => i > same.i && x.heading !== undefined);
      const blockEnd = next === -1 || next > end ? end : next;
      const present = new Set(texts.slice(same.i + 1, blockEnd).map((t) => t.trimEnd()));
      insert = bullets.filter((b) => !present.has(b));
      if (insert.length === 0) return { body, added: '', unchanged: true };
      insertAt = endOfContent(texts, same.i, blockEnd);
    } else {
      const later = days.find((d) => d.day! > day);
      insertAt = endOfContent(texts, start + (info[start + 1]?.underline ? 1 : 0), later ? later.i : end);
      const dayLevel = latest ? latest.heading! : level + 1;
      shape = { day: { depth: dayLevel, text: dayHeading(day) } };
      insert = [
        ...((latest ? blank(texts[latest.i - 1]) : true) ? [''] : []),
        `${'#'.repeat(dayLevel)} ${dayHeading(day)}`,
        ...((latest ? blank(texts[latest.i + 1]) : false) ? [''] : []),
        ...bullets,
      ];
    }
  }

  // Line endings: the new lines take the ending of the line before them; an unterminated last line gets one.
  const counts = new Map<string, number>();
  for (const l of lines) if (l.eol) counts.set(l.eol, (counts.get(l.eol) ?? 0) + 1);
  const common = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '\n';
  const prev = lines[insertAt - 1];
  const eol = prev?.eol || common;
  const out = lines.map((l) => ({ ...l }));
  let lastEol = eol;
  if (prev && prev.eol === '') {
    out[insertAt - 1].eol = eol;
    lastEol = '';
  }
  const added = insert.map((t, i) => ({ text: t, eol: i === insert.length - 1 && insertAt === lines.length ? lastEol : eol }));
  out.splice(insertAt, 0, ...added);
  const result = out.map((l) => l.text + l.eol).join('');
  checkDayLogShape(body, result, shape);
  return {
    body: result,
    added: insert.filter((l, i) => !(i === 0 && l === '')).join('\n'),
    unchanged: false,
  };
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

// ─── Structural allowlist (the real guard) ──────────────────────────────────

/** The day log would change the page in a way the allowlist doesn't permit. Nothing should be written. */
export class DayLogRejected extends Error {
  constructor(reason: string) {
    super(`rejected: ${reason}`);
    this.name = 'DayLogRejected';
  }
}

export type ShapeExpectation = {
  /** A new day: exactly this heading must precede the list. Absent: items appended to an existing day. */
  day?: { depth: number; text: string };
  /** The page had no Logs section: a `## Logs` heading precedes the day. */
  logs?: boolean;
};

const INLINE_OK = new Set(['text', 'emphasis', 'strong', 'delete', 'inlineCode', 'break', 'link']);

/** Node without source positions (positions shift after the insertion; structure must not). */
function bare(node: MdNode): unknown {
  const { position: _p, children, ...rest } = node;
  return children ? { ...rest, children: children.map(bare) } : rest;
}
const same = (a: MdNode, b: MdNode) => JSON.stringify(bare(a)) === JSON.stringify(bare(b));
const plainText = (n: MdNode): string => (n.value ?? '') + (n.children ?? []).map(plainText).join('');

function checkInline(node: MdNode, inLink: boolean): void {
  if (!INLINE_OK.has(node.type) || (inLink && node.type === 'link')) {
    throw new DayLogRejected(`the text would add ${node.type === 'html' ? 'raw html' : `a ${node.type}`}`);
  }
  if (node.type === 'link' && !/^(?:https?:|mailto:)/i.test(node.url ?? '')) {
    throw new DayLogRejected('a link URL must be http(s) or mailto');
  }
  for (const c of node.children ?? []) checkInline(c, inLink || node.type === 'link');
}

function checkList(list: MdNode): void {
  if (list.type !== 'list') throw new DayLogRejected(`the text would add a ${list.type}, not one list`);
  if ((list as { ordered?: boolean }).ordered) throw new DayLogRejected('the text would add an ordered list');
  for (const item of list.children ?? []) checkItem(item);
}

function checkItem(item: MdNode): void {
  if (item.type !== 'listItem') throw new DayLogRejected(`the text would add a ${item.type}`);
  const checked = (item as { checked?: boolean | null }).checked;
  if (checked !== null && checked !== undefined) throw new DayLogRejected('the text would add a task box');
  for (const c of item.children ?? []) {
    if (c.type === 'paragraph') for (const i of c.children ?? []) checkInline(i, false);
    else if (c.type === 'list') checkList(c);
    else throw new DayLogRejected(`the text would add a ${c.type}`);
  }
}

/** Definitions, footnote definitions and headings of a tree, as comparable strings. */
function landmarks(tree: MdNode): string[] {
  const out: string[] = [];
  const walk = (n: MdNode) => {
    if (n.type === 'definition') out.push(`def ${n.identifier} ${n.url}`);
    if (n.type === 'footnoteDefinition') out.push(`fn ${n.identifier} ${JSON.stringify(bare(n))}`);
    if (n.type === 'heading') out.push(`h${(n as { depth?: number }).depth} ${plainText(n)}`);
    (n.children ?? []).forEach(walk);
  };
  walk(tree);
  return out;
}

/**
 * Parses `before` and `after` with the exporter's Markdown parser and requires that the only difference is the day
 * log: one inserted block at one place (optionally `## Logs`, then the expected day heading, then ONE bullet list) or
 * new items appended to one existing list, where every new item holds only paragraphs (inline: text, emphasis,
 * strong, delete, inline code, breaks, http(s)/mailto links) and nested lists of the same shape. Definitions,
 * footnote definitions and headings elsewhere must be unchanged. Throws DayLogRejected otherwise.
 */
export function checkDayLogShape(before: string, after: string, expect: ShapeExpectation): void {
  const a = parseMarkdown(before).children ?? [];
  const b = parseMarkdown(after).children ?? [];
  let p = 0;
  while (p < a.length && p < b.length && same(a[p], b[p])) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && same(a[a.length - 1 - s], b[b.length - 1 - s])) s++;
  const oldMid = a.slice(p, a.length - s);
  const newMid = b.slice(p, b.length - s);
  const added: MdNode[] = [];

  if (oldMid.length === 0) {
    const rest = [...newMid];
    if (expect.logs) {
      const h = rest.shift();
      if (!h || h.type !== 'heading' || plainText(h) !== 'Logs') throw new DayLogRejected('the Logs heading is not where expected');
      added.push(h);
    }
    if (expect.day) {
      const h = rest.shift();
      if (!h || h.type !== 'heading' || (h as { depth?: number }).depth !== expect.day.depth || plainText(h) !== expect.day.text) {
        throw new DayLogRejected(`the day heading (${'#'.repeat(expect.day.depth)} ${expect.day.text}) is not where expected`);
      }
      added.push(h);
    }
    if (rest.length !== 1) {
      throw new DayLogRejected(rest.length === 0 ? 'no list was added' : `the text would add ${rest.length} blocks, not one list`);
    }
    checkList(rest[0]);
    added.push(rest[0]);
  } else if (!expect.day && oldMid.length === 1 && newMid.length === 1 && oldMid[0].type === 'list' && newMid[0].type === 'list') {
    const [o, n] = [oldMid[0], newMid[0]] as [MdNode & Record<string, unknown>, MdNode & Record<string, unknown>];
    const oi = o.children ?? [];
    const ni = n.children ?? [];
    if (o.ordered !== n.ordered || o.spread !== n.spread || ni.length <= oi.length || !oi.every((x, i) => same(x, ni[i]))) {
      throw new DayLogRejected('the text changes the page outside the new entry');
    }
    for (const item of ni.slice(oi.length)) checkItem(item);
  } else {
    throw new DayLogRejected(
      expect.day
        ? `the text changes the page outside the new entry, or the day heading (${'#'.repeat(expect.day.depth)} ${expect.day.text}) is missing`
        : 'the text changes the page outside the new entry',
    );
  }

  const wanted = [...landmarks({ type: 'root', children: a }), ...added.flatMap((x) => landmarks(x))].sort();
  if (JSON.stringify(landmarks({ type: 'root', children: b }).sort()) !== JSON.stringify(wanted)) {
    throw new DayLogRejected('the text changes definitions, footnotes or headings elsewhere on the page');
  }
}
