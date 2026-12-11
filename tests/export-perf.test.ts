/**
 * Linear-time text helpers (summaries, search text) and parser input limits.
 * The regex versions below are the old implementations, kept only as test oracles on short inputs: the linear
 * scanners must give byte-identical results so the built site does not change.
 */
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lintEntry, parseBody, runExport, stripInline, type BrainEntry } from '../scripts/lib/brain-export.ts';
import { extractSearchText } from '../src/lib/content';
import { dropMarkdownImages, dropTags, replaceFencedCode, unwrapMarkdownLinks } from '../src/lib/inline-markdown';

// ─── Oracles (old regexes) ──────────────────────────────────────────────────
const oldStripInline = (text: string) =>
  text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
function oldExtractSearchText(markdown: string, maxLen = 600): string {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  const cut = cleaned.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.7 ? cut.slice(0, lastSpace) : cut).trim();
}

/** Deterministic PRNG so failures reproduce. */
function rng(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
}
const ALPHABET = ['!', '[', ']', '(', ')', '<', '>', '`', '```', 'a', 'b', ' ', '\n', '*', '_', '**', '#'];
function randomText(r: () => number, max = 40): string {
  let s = '';
  const n = Math.floor(r() * max);
  for (let i = 0; i < n; i++) s += ALPHABET[Math.floor(r() * ALPHABET.length)];
  return s;
}

// Equivalence checks over 20,000 random samples: correctness, not speed. Vitest's 5 s default
// timed out on a CI runner, which would block brain-sync's auto-merge.
describe('linear scanners match the old regexes exactly', { timeout: 60_000 }, () => {
  const r = rng(42);
  const samples = Array.from({ length: 20000 }, () => randomText(r));

  it('dropMarkdownImages ≡ s.replace(/!\\[[^\\]]*\\]\\([^)]*\\)/g, x)', () => {
    for (const s of samples) for (const x of ['', ' ']) expect(dropMarkdownImages(s, x)).toBe(s.replace(/!\[[^\]]*\]\([^)]*\)/g, x));
  });
  it('unwrapMarkdownLinks ≡ s.replace(/\\[([^\\]]+)\\]\\([^)]*\\)/g, "$1")', () => {
    for (const s of samples) expect(unwrapMarkdownLinks(s)).toBe(s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'));
  });
  it('dropTags ≡ s.replace(/<[^>]+>/g, " ")', () => {
    for (const s of samples) expect(dropTags(s, ' ')).toBe(s.replace(/<[^>]+>/g, ' '));
  });
  it('replaceFencedCode ≡ s.replace(/```[\\s\\S]*?```/g, " ")', () => {
    for (const s of samples) expect(replaceFencedCode(s, ' ')).toBe(s.replace(/```[\s\S]*?```/g, ' '));
  });
  it('summaries and search text are unchanged', () => {
    for (const s of samples) {
      expect(stripInline(s)).toBe(oldStripInline(s));
      expect(extractSearchText(s, 30)).toBe(oldExtractSearchText(s, 30));
    }
  });
});

// ─── Pathological inputs (~255 KiB) ─────────────────────────────────────────
const SIZE = 255 * 1024;
const fill = (unit: string, prefix = '') => prefix + unit.repeat(Math.floor((SIZE - prefix.length) / unit.length));
const PATHOLOGICAL: [string, string][] = [
  ['x [[[[…', fill('[', 'x ')],
  ['![a repeated', fill('![a')],
  ['[a]( repeated', fill('[a](')],
  ['<<<< (search tags)', fill('<')],
  ['```x repeated (search fences)', fill('```x')],
  ['![ ]( mixed', fill('![](')],
];

const fast = (fn: () => unknown) => {
  const t0 = performance.now();
  fn();
  return performance.now() - t0;
};

describe('pathological inputs are linear', () => {
  it.each(PATHOLOGICAL)('parseBody summary: %s < 1 s', (_n, input) => {
    expect(fast(() => parseBody(input))).toBeLessThan(1000);
  });
  it.each(PATHOLOGICAL)('extractSearchText: %s < 1 s', (_n, input) => {
    expect(fast(() => extractSearchText(input))).toBeLessThan(1000);
  });
});

// ─── Export: whole pipeline + parser limits ─────────────────────────────────
const BASE = 'https://brain.example.test';
type E = { id: string; title: string; body: string };
function fakeBrain(entries: E[]) {
  return (async (input: string | URL) => {
    const url = new URL(String(input));
    if (url.pathname === '/api/v2/entries') {
      const tags = url.searchParams.get('tags');
      const items = tags === 'public,site-post'
        ? entries.map((e) => ({ id: e.id, project: 'writing', title: e.title, status: 'active', tags: ['public', 'site-post'], updated_at: '2026-12-10T00:00:00Z' }))
        : [];
      return Response.json({ items, next_cursor: null });
    }
    const e = entries.find((x) => url.pathname === `/api/v2/entries/${x.id}`);
    if (e) {
      return Response.json({ id: e.id, project: 'writing', title: e.title, status: 'active', tags: ['public', 'site-post'],
        body: e.body, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-10T00:00:00Z', metadata: {} });
    }
    return new Response('nf', { status: 404 });
  }) as typeof fetch;
}

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'export-perf-'));
  await mkdir(join(root, 'src/content/posts'), { recursive: true });
  await writeFile(join(root, 'src/content/posts/keep.md'), '---\ntitle: K\n---\n');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
const exportOne = (body: string, id = 'perf0001') =>
  runExport({ root, baseUrl: BASE, token: 't', fetch: fakeBrain([{ id, title: 'Perf', body }]) });

describe('export of pathological bodies finishes in < 1 s', () => {
  it.each(PATHOLOGICAL.filter(([n]) => !n.includes('search')))('%s', async (_n, input) => {
    const t0 = performance.now();
    await exportOne(input).catch(() => undefined);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe('parser input limits (fail closed before any parsing)', () => {
  it.each([
    ['128 KiB of &lt; (crashed the parser)', '&lt;'.repeat(32 * 1024), /perf0001.*2,?001|perf0001.*entities/],
    ['128 KiB of &#106;', '&#106;'.repeat(21 * 1024), /perf0001.*entities/],
    ['2,001 entities', 'x &amp; '.repeat(2001), /perf0001.*entities/],
    ['brn_ repeated (65k _ delimiters)', 'brn_'.repeat(64000), /perf0001.*(_|delimiter)/],
    ['5,001 * delimiters', 'a*'.repeat(5001), /perf0001.*delimiter/],
    ['a 1,001-char _ run', 'x ' + '_'.repeat(1001), /perf0001.*run/],
    ['a 1,001-char * run', 'x ' + '*'.repeat(1001), /perf0001.*run/],
  ])('rejects %s quickly with a clear message', async (_n, body, message) => {
    const t0 = performance.now();
    const err = await exportOne(body).catch((e) => e);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(err).toBeInstanceOf(Error);
    expect(String(err)).toMatch(message);
    expect(existsSync(join(root, 'src/content/posts/keep.md'))).toBe(true);
  });

  it('accepts content at the limits (2,000 entities, 5,000 delimiters, 1,000-char runs)', async () => {
    const body = 'x &amp; '.repeat(2000) + '\n\n' + 'a_'.repeat(4000) + '\n\n' + '*'.repeat(1000);
    await expect(exportOne(body)).resolves.toMatchObject({ posts: 1 });
  });

  it('lintEntry reports instead of crashing on 128 KiB of &lt;', () => {
    const entry = { id: 'lint0001', title: 't', status: 'active', content: '&lt;'.repeat(32 * 1024), modified: '', tags: [] } as BrainEntry;
    expect(lintEntry(entry)).toEqual([{ id: 'lint0001', rule: 'parse-limit' }]);
  });
});
