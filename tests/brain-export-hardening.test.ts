/**
 * Hardening from the brain:lint review: tags are safety-linted and never echoed in errors, future log dates fail
 * closed (they would push a card's `updated:` into the future), revision paging is bounded, and the pre-flight never
 * reports a URL built from text that tripped the lint.
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contentDay, ExportDataError, ExportLintError, lintCandidate, runExport } from '../scripts/lib/brain-export.ts';

const BASE = 'https://brain.example.test';
const NOW = new Date('2026-12-10T18:00:00Z');

type Entry = { id: string; project?: string; title: string; tags: string[]; body?: string; created?: string; metadata?: Record<string, unknown> };

function fakeBrain(entries: Entry[]) {
  const v2 = (e: Entry) => ({
    id: e.id, project: e.project, type: 'report', title: e.title, status: 'active', tags: e.tags,
    created_at: e.created ?? '2026-12-01T09:00:00Z', updated_at: '2026-12-02T10:00:00Z',
  });
  return (async (input: string | URL) => {
    const url = new URL(String(input));
    if (url.pathname === '/api/v2/entries') {
      const want = (url.searchParams.get('tags') ?? '').split(',').filter(Boolean);
      return Response.json({ items: entries.filter((e) => want.every((t) => e.tags.includes(t))).map(v2), next_cursor: null });
    }
    const rm = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)\/revisions(?:\/(\d+))?$/);
    const re = rm && entries.find((x) => x.id === rm[1]);
    if (re && rm) {
      if (!rm[2]) return Response.json({ items: [{ revision: 1, created_at: v2(re).updated_at }], next_cursor: null });
      return Response.json({ revision: 1, snapshot: { ...v2(re), body: re.body ?? 'Text.\n' } });
    }
    const m = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)$/);
    const e = m && entries.find((x) => x.id === decodeURIComponent(m[1]));
    if (e) return Response.json({ ...v2(e), body: e.body ?? 'Text.\n', metadata: e.metadata ?? {} });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}

const card: Entry = { id: 'c1', project: 'sprout', title: 'Project: Sprout', tags: ['public', 'site-project'], metadata: { site: { slug: 'sprout' } } };
const log = (over: Partial<Entry>): Entry => ({ id: 'l1', project: 'sprout', title: 'Update', tags: ['public', 'site-log'], ...over });

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'brain-hardening-'));
  await mkdir(join(root, 'src/content'), { recursive: true });
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
const exportOf = (entries: Entry[]) => runExport({ root, baseUrl: BASE, token: 't', fetch: fakeBrain(entries), now: NOW });
const failure = async (entries: Entry[]) => {
  try {
    await exportOf(entries);
  } catch (err) {
    return err as Error;
  }
  throw new Error('export did not fail');
};

describe('tags: safety-linted, never echoed', () => {
  it('a secret or private host in a tag fails the export with the rule name only', async () => {
    const err = await failure([card, log({ tags: ['public', 'site-log', 'rotated-AKIAIOSFODNN7EXAMPLE'] })]);
    expect(err).toBeInstanceOf(ExportLintError);
    expect(err.message).toContain('entry l1: token');
    expect(err.message).not.toContain('AKIA');
    const host = await failure([card, log({ tags: ['public', 'site-log', 'nas.lan'] })]);
    expect(host.message).toContain('internal-host');
    expect(host.message).not.toContain('nas.lan');
  });

  it.each([
    ['wrong case', 'Project:SecretThing'],
    ['bad slug', 'project:Secret_Thing'],
  ])('a malformed project: tag (%s) is reported without its text', async (_n, tag) => {
    const err = await failure([card, log({ tags: ['public', 'site-log', tag] })]);
    expect(err).toBeInstanceOf(ExportDataError);
    expect(err.message).toContain('entry l1');
    expect(err.message.toLowerCase()).not.toContain('secret');
  });

  it('lintCandidate lints tags too', () => {
    const r = lintCandidate({ kind: 'log', title: 'Hi', body: 'Fine.', project: 'sprout', tags: ['site-log', '10.0.0.5'] }, NOW);
    expect(r.findings.map((f) => f.rule)).toEqual(['private-ipv4']);
  });
});

describe('future log dates fail closed', () => {
  it('a metadata.site.date after today (UTC) fails the export', async () => {
    const err = await failure([card, log({ metadata: { site: { date: '2026-12-11' } } })]);
    expect(err).toBeInstanceOf(ExportDataError);
    expect(err.message).toMatch(/entry l1: .*in the future/);
  });

  it('today is fine', async () => {
    const r = await exportOf([card, log({ metadata: { site: { date: '2026-12-10' } } })]);
    expect(r.logs).toBe(1);
  });

  it('lintCandidate reports it as a metadata finding', () => {
    const r = lintCandidate({ kind: 'log', title: 'Hi', body: 'Fine.', project: 'sprout', metadata: { site: { date: '2027-01-01' } } }, NOW);
    expect(r.findings.map((f) => f.rule)).toEqual(['metadata']);
    expect(r.findings[0].message).toContain('in the future');
  });
});

describe('lintCandidate: no URL when anything was found', () => {
  it.each([
    ['token', 'Rotated AKIAIOSFODNN7EXAMPLE'],
    ['ip', 'Moved to 192.168.1.20'],
    ['host', 'Moved to nas.lan'],
  ])('%s in the title', (_n, title) => {
    const r = lintCandidate({ kind: 'log', title, body: 'Fine.', project: 'sprout' }, NOW);
    expect(r.findings.length).toBeGreaterThan(0);
    expect(r.url).toBeUndefined();
    expect(JSON.stringify(r).toLowerCase()).not.toMatch(/akia|192-168|nas-lan/);
  });

  it('a non-safety finding also drops the URL', () => {
    const r = lintCandidate({ kind: 'card', title: 'Sprout', body: 'A card.' }, NOW);
    expect(r.findings.map((f) => f.rule)).toEqual(['card-title']);
    expect(r.url).toBeUndefined();
  });
});

describe('contentDay: bounded revision paging', () => {
  const pages = (page: (n: number) => { items: unknown[]; next_cursor: string | null }) => {
    let n = 0;
    return (async () => Response.json(page(n++))) as unknown as typeof fetch;
  };
  const opts = (f: typeof fetch) => ({ baseUrl: BASE, token: 't', fetch: f });

  it('an empty page that still has a cursor fails closed', async () => {
    await expect(contentDay(opts(pages(() => ({ items: [], next_cursor: 'x' }))), 'e1')).rejects.toThrow(/empty page/);
  });

  it('endless one-item pages stop at the page cap', async () => {
    const f = pages((n) => ({ items: [{ revision: 1000 - n, created_at: '2026-12-01T00:00:00Z' }], next_cursor: String(n + 1) }));
    // Every snapshot is identical, so the walk keeps asking for older revisions.
    const withSnap = (async (input: string | URL) =>
      /\/revisions\/\d+$/.test(new URL(String(input)).pathname) ? Response.json({ snapshot: { title: 't' } }) : f(input)) as typeof fetch;
    await expect(contentDay(opts(withSnap), 'e1')).rejects.toThrow(/pages/);
  });
});
