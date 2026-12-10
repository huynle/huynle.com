/**
 * Card and Now dates (quirk tvch546a, Huy's rule): a card's `updated:` = the newest of
 *  (a) the last revision that changed its title, body or status, and
 *  (b) the date of its newest published log.
 * Metadata-only edits (slug pins, project moves, notes) never move it.
 */
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runExport } from '../scripts/lib/brain-export.ts';

const BASE = 'https://brain.example.test';

type Snap = { title?: string; body?: string; status?: string; project?: string; metadata?: Record<string, unknown> };
type Rev = Snap & { at: string };
type Entry = {
  id: string;
  project: string;
  title: string;
  tags: string[];
  body?: string;
  status?: string;
  created?: string;
  metadata?: Record<string, unknown>;
  /** Oldest first; each revision overrides fields of the previous one. Default: one revision = the entry. */
  revisions?: Rev[];
};

/** Brain v2 stand-in with revision history; `revPage` forces small revision pages to exercise pagination. */
function fakeBrain(entries: Entry[], opts: { revPage?: number; failRevisionsOf?: string } = {}) {
  const calls: string[] = [];
  const history = (e: Entry) => {
    const revs = e.revisions ?? [{ at: e.created ?? '2026-12-01T09:00:00Z' }];
    let cur: Required<Pick<Snap, 'title' | 'body' | 'status' | 'project'>> & { metadata: Record<string, unknown> } = {
      title: e.title, body: e.body ?? 'Text.\n', status: e.status ?? 'active', project: e.project, metadata: e.metadata ?? {},
    };
    // Build snapshots oldest→newest: revision 1 starts from its own fields merged onto the final entry's defaults.
    const snaps = revs.map((r, i) => {
      cur = { ...cur, ...Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'at')) } as typeof cur;
      return { revision: i + 1, created_at: r.at, snapshot: { id: e.id, ...cur } };
    });
    return snaps;
  };
  const v2 = (e: Entry) => {
    const last = history(e).at(-1)!;
    return {
      id: e.id, project: last.snapshot.project, type: 'walkthrough', title: last.snapshot.title, status: last.snapshot.status,
      tags: e.tags, created_at: e.created ?? '2026-12-01T09:00:00Z', updated_at: last.created_at,
      revision: last.revision,
    };
  };
  const fn = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    if (url.pathname === '/api/v2/entries') {
      const want = (url.searchParams.get('tags') ?? '').split(',').filter(Boolean);
      return Response.json({ items: entries.filter((e) => want.every((t) => e.tags.includes(t))).map(v2), next_cursor: null });
    }
    let m = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)\/revisions$/);
    if (m) {
      const e = entries.find((x) => x.id === m![1]);
      if (!e || opts.failRevisionsOf === e.id) return new Response('boom', { status: 500 });
      const all = history(e).reverse().map((h) => ({ revision: h.revision, created_at: h.created_at, title: h.snapshot.title, note: null, created_by: 'u' }));
      const size = Math.min(opts.revPage ?? 200, Number(url.searchParams.get('limit') ?? 50));
      const start = Number(url.searchParams.get('cursor') ?? 0);
      const next = start + size < all.length ? String(start + size) : null;
      return Response.json({ items: all.slice(start, start + size), next_cursor: next });
    }
    m = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)\/revisions\/(\d+)$/);
    if (m) {
      const e = entries.find((x) => x.id === m![1]);
      const h = e && history(e).find((x) => x.revision === Number(m![2]));
      if (!h || opts.failRevisionsOf === e!.id) return new Response('nope', { status: 404 });
      return Response.json({ entry_id: e!.id, revision: h.revision, created_at: h.created_at, created_by: 'u', note: null, snapshot: h.snapshot });
    }
    m = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)$/);
    const e = m && entries.find((x) => x.id === decodeURIComponent(m![1]));
    if (e) {
      const last = history(e).at(-1)!.snapshot;
      return Response.json({ ...v2(e), body: last.body, metadata: last.metadata });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { fn, calls };
}

const card = (id: string, project: string, title: string, revisions?: Rev[], over: Partial<Entry> = {}): Entry => ({
  id, project, title: `Project: ${title}`, tags: ['public', 'site-project'], body: `${title} summary.\n`, revisions, ...over,
});
const log = (id: string, project: string, title: string, created: string, over: Partial<Entry> = {}): Entry => ({
  id, project, title, tags: ['public', 'site-log'], body: `${title}.\n`, created, ...over,
});

let root: string;
const read = (rel: string) => readFile(join(root, rel), 'utf8');
const updated = async (file: string) => (await read(file)).match(/^updated: (.*)$/m)?.[1];
const run = (entries: Entry[], opts?: Parameters<typeof fakeBrain>[1]) => {
  const brain = fakeBrain(entries, opts);
  return { brain, result: runExport({ root, baseUrl: BASE, token: 't', fetch: brain.fn }) };
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'brain-dates-'));
  await mkdir(join(root, 'src/content/projects'), { recursive: true });
  await writeFile(join(root, 'src/content/now.md'), '---\nupdated: 2020-01-01\n---\n\nOld.\n');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('card updated = last content change (title, body, status)', () => {
  it('ignores a newer metadata-only revision (slug pin)', async () => {
    const c = card('c1', 'brain-api', 'Brain', [
      { at: '2026-10-23T10:00:00Z' },
      { at: '2026-12-08T10:00:00Z', body: 'Brain summary, edited.\n' },
      { at: '2026-12-10T22:00:00Z', metadata: { site: { slug: 'brain' } } },
    ]);
    await run([c]).result;
    expect(await updated('src/content/projects/brain.md')).toBe('2026-12-08');
  });

  it('ignores a project move (Sprout huynle-com → sprout)', async () => {
    const c = card('c1', 'sprout', 'Sprout', [
      { at: '2026-12-08T10:00:00Z', project: 'huynle-com' },
      { at: '2026-12-10T22:19:00Z', project: 'sprout' },
      { at: '2026-12-10T23:00:00Z', metadata: { site: { slug: 'sprout' } } },
    ]);
    await run([c]).result;
    expect(await updated('src/content/projects/sprout.md')).toBe('2026-12-08');
  });

  it.each([
    ['title', { title: 'Project: Brain v2' }],
    ['body', { body: 'New body.\n' }],
    ['status', { status: 'completed' }],
  ])('a %s change counts', async (_n, change) => {
    const pin = { metadata: { site: { slug: 'brain' } } }; // keeps the file name when the title changes
    const c = card('c1', 'p', 'Brain', [{ at: '2026-10-23T10:00:00Z' }, { at: '2026-12-05T10:00:00Z', ...change }, { at: '2026-12-10T10:00:00Z', ...pin }]);
    await run([c]).result;
    expect(await updated('src/content/projects/brain.md')).toBe('2026-12-05');
  });

  it('revision 1 counts as a change', async () => {
    const c = card('c1', 'p', 'Brain', [{ at: '2026-10-23T10:00:00Z' }, { at: '2026-12-10T10:00:00Z', metadata: { x: 1 } }]);
    await run([c]).result;
    expect(await updated('src/content/projects/brain.md')).toBe('2026-10-23');
  });

  it('pages through the revision list', async () => {
    const c = card('c1', 'p', 'Brain', [
      { at: '2026-10-23T10:00:00Z' },
      { at: '2026-11-01T10:00:00Z', metadata: { a: 1 } },
      { at: '2026-11-02T10:00:00Z', metadata: { a: 2 } },
      { at: '2026-11-03T10:00:00Z', metadata: { a: 3 } },
    ]);
    const { brain, result } = run([c], { revPage: 1 });
    await result;
    expect(await updated('src/content/projects/brain.md')).toBe('2026-10-23');
    expect(brain.calls.filter((u) => u.startsWith('/api/v2/entries/c1/revisions?')).length).toBeGreaterThan(1);
  });

  it('stops at the first content change (bounded requests) and asks only about cards and Now', async () => {
    const c = card('c1', 'p', 'Brain', [{ at: '2026-10-23T10:00:00Z' }, { at: '2026-11-01T10:00:00Z' }, { at: '2026-12-08T10:00:00Z', body: 'B\n' }]);
    const post: Entry = { id: 'p1', project: 'writing', title: 'Post', tags: ['public', 'site-post'] };
    const { brain, result } = run([c, post]);
    await result;
    const revCalls = brain.calls.filter((u) => u.includes('/revisions'));
    expect(revCalls.every((u) => u.startsWith('/api/v2/entries/c1/'))).toBe(true);
    expect(revCalls.filter((u) => /\/revisions\/\d+$/.test(u)).length).toBeLessThanOrEqual(2);
  });

  it('fails closed when the revision API fails, writing nothing', async () => {
    const err = await run([card('c1', 'p', 'Brain')], { failRevisionsOf: 'c1' }).result.catch((e) => e);
    expect(String(err)).toMatch(/500|revision/);
    expect(await readdir(join(root, 'src/content/projects'))).toEqual([]);
  });
});

describe('card updated also follows its newest published log', () => {
  const c = () => card('c1', 'electronics', 'Bench Scope', [{ at: '2026-11-01T10:00:00Z' }]);

  it('a newer published log moves the card date', async () => {
    await run([c(), log('l1', 'electronics', 'Up', '2026-12-09T08:00:00Z'), log('l2', 'electronics', 'Older', '2026-11-20T08:00:00Z')]).result;
    expect(await updated('src/content/projects/bench-scope.md')).toBe('2026-12-09');
  });

  it('an older log does not move it back', async () => {
    await run([c(), log('l1', 'electronics', 'Old', '2026-10-01T08:00:00Z')]).result;
    expect(await updated('src/content/projects/bench-scope.md')).toBe('2026-11-01');
  });

  it("a skipped log (its card is retired) does not move a live card's date", async () => {
    const retired = card('r1', 'electronics', 'Old Scope', undefined, { tags: ['site-project'] });
    const skipped = log('l1', 'electronics', 'Up', '2026-12-09T08:00:00Z', { tags: ['public', 'site-log', 'project:old-scope'] });
    const { result } = run([c(), retired, skipped]);
    expect((await result).warnings).toHaveLength(1);
    expect(await updated('src/content/projects/bench-scope.md')).toBe('2026-11-01');
  });

  it("uses the log's metadata.site.date", async () => {
    await run([c(), log('l1', 'electronics', 'Up', '2026-11-02T08:00:00Z', { metadata: { site: { date: '2026-12-07' } } })]).result;
    expect(await updated('src/content/projects/bench-scope.md')).toBe('2026-12-07');
  });
});

describe('now.md updated = last content change', () => {
  it('ignores metadata-only revisions', async () => {
    const now: Entry = {
      id: 'n1', project: 'assistant', title: 'Now', tags: ['public', 'site-now'], body: 'Doing things.\n',
      revisions: [{ at: '2026-12-01T10:00:00Z' }, { at: '2026-12-04T10:00:00Z', body: 'Doing more things.\n' }, { at: '2026-12-10T10:00:00Z', metadata: { a: 1 } }],
    };
    await run([now]).result;
    expect(await updated('src/content/now.md')).toBe('2026-12-04');
  });
});
