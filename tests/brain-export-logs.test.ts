/**
 * Logs resolve to project cards by Brain project (decision b28rv1pe), cards may pin their slug, and logs of retired
 * cards are skipped with a warning instead of failing the sync.
 */
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runExport } from '../scripts/lib/brain-export.ts';

const BASE = 'https://brain.example.test';

type Entry = {
  id: string;
  project?: string;
  title: string;
  tags: string[];
  body?: string;
  status?: string;
  created?: string;
  metadata?: Record<string, unknown>;
};

/** Brain v2 stand-in: `tags` filter = entry carries all of them (any status), per-entry get. */
const calls: string[] = [];
function fakeBrain(entries: Entry[]) {
  const v2 = (e: Entry) => ({
    id: e.id,
    project: e.project,
    type: 'walkthrough',
    title: e.title,
    status: e.status ?? 'active',
    tags: e.tags,
    created_at: e.created ?? '2026-12-01T09:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
  });
  return (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (url.pathname === '/api/v2/entries') {
      const want = (url.searchParams.get('tags') ?? '').split(',').filter(Boolean);
      return Response.json({ items: entries.filter((e) => want.every((t) => e.tags.includes(t))).map(v2), next_cursor: null });
    }
    // One revision per entry (revision 1 at updated_at): the content date equals the entry date.
    const rm = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)\/revisions(?:\/(\d+))?$/);
    const re = rm && entries.find((x) => x.id === decodeURIComponent(rm[1]));
    if (re && rm) {
      if (!rm[2]) return Response.json({ items: [{ revision: 1, created_at: v2(re).updated_at, created_by: 'u', note: null, title: re.title }], next_cursor: null });
      return Response.json({ entry_id: re.id, revision: 1, created_at: v2(re).updated_at, created_by: 'u', note: null, snapshot: { ...v2(re), body: re.body ?? 'Text.\n', metadata: re.metadata ?? {} } });
    }
    const m = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)$/);
    const e = m && entries.find((x) => x.id === decodeURIComponent(m[1]));
    if (e) return Response.json({ ...v2(e), body: e.body ?? 'Text.\n', metadata: e.metadata ?? {} });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}

const card = (id: string, project: string, title: string, over: Partial<Entry> = {}): Entry => ({
  id,
  project,
  title: `Project: ${title}`,
  tags: ['public', 'site-project'],
  body: `${title} summary.\n`,
  ...over,
});
const log = (id: string, project: string, title: string, over: Partial<Entry> = {}): Entry => ({
  id,
  project,
  title,
  tags: ['public', 'site-log'],
  body: `${title} happened.\n`,
  ...over,
});

let root: string;
const read = (rel: string) => readFile(join(root, rel), 'utf8');
const logsDir = () => join(root, 'src/content/logs');
const run = (entries: Entry[]) => runExport({ root, baseUrl: BASE, token: 't', fetch: fakeBrain(entries) });

beforeEach(async () => {
  calls.length = 0;
  root = await mkdtemp(join(tmpdir(), 'brain-logs-'));
  await mkdir(logsDir(), { recursive: true });
  await writeFile(join(logsDir(), 'keep.md'), 'x');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('logs without a project: tag resolve by Brain project', () => {
  it('belongs to the single public card in the same Brain project', async () => {
    const result = await run([card('c1', 'electronics', 'Bench Scope'), card('c2', 'hindsight', 'Hindsight'), log('l1', 'electronics', 'First light')]);
    expect(await read('src/content/logs/2026-12-01-first-light.md')).toContain('project: "bench-scope"\n');
    expect(result.logs).toBe(1);
    expect(result.warnings).toEqual([]);
  });

  it('fails closed when the Brain project has two public cards', async () => {
    const err = await run([card('c1', 'electronics', 'A'), card('c2', 'electronics', 'B'), log('l1', 'electronics', 'Up')]).catch((e) => e);
    expect(String(err)).toMatch(/l1/);
    expect(String(err)).toMatch(/electronics/);
    expect(String(err)).toMatch(/2 /);
    expect(await readdir(logsDir())).toEqual(['keep.md']);
  });

  it('fails closed when the Brain project has no card at all', async () => {
    const err = await run([card('c1', 'hindsight', 'Hindsight'), log('l1', 'electronics', 'Up')]).catch((e) => e);
    expect(String(err)).toMatch(/l1.*electronics|electronics.*l1/);
    expect(await readdir(logsDir())).toEqual(['keep.md']);
  });

  it('an explicit project:<slug> tag wins over the Brain project', async () => {
    const l = log('l1', 'electronics', 'Up', { tags: ['public', 'site-log', 'project:hindsight'] });
    await run([card('c1', 'electronics', 'Bench Scope'), card('c2', 'hindsight', 'Hindsight'), l]);
    expect(await read('src/content/logs/2026-12-01-up.md')).toContain('project: "hindsight"\n');
  });

  it('still fails with more than one project: tag', async () => {
    const l = log('l1', 'electronics', 'Up', { tags: ['public', 'site-log', 'project:a', 'project:b'] });
    await expect(run([card('c1', 'electronics', 'A'), l])).rejects.toThrow(/l1/);
  });

  it('still fails on an explicit slug that no card has (typo)', async () => {
    const l = log('l1', 'electronics', 'Up', { tags: ['public', 'site-log', 'project:bench-scoep'] });
    await expect(run([card('c1', 'electronics', 'Bench Scope'), l])).rejects.toThrow(/l1.*bench-scoep/);
    expect(await readdir(logsDir())).toEqual(['keep.md']);
  });
});

describe('pinned card slugs (metadata.site.slug)', () => {
  it('keeps the file name and URL when the title changes', async () => {
    const c = card('c1', 'electronics', 'Brand New Name', { metadata: { site: { slug: 'bench-scope' } } });
    const l = log('l1', 'electronics', 'Up', { tags: ['public', 'site-log', 'project:bench-scope'] });
    await run([c, l]);
    expect(existsSync(join(root, 'src/content/projects/bench-scope.md'))).toBe(true);
    expect(existsSync(join(root, 'src/content/projects/brand-new-name.md'))).toBe(false);
    expect(await read('src/content/logs/2026-12-01-up.md')).toContain('project: "bench-scope"\n');
  });

  it.each([['Bench Scope'], ['bench_scope'], ['-bench'], ['bench-'], ['a--b'], ['index'], [''], [42]])('rejects slug %j', async (slug) => {
    const c = card('badslug1', 'electronics', 'X', { metadata: { site: { slug } } });
    await expect(run([c])).rejects.toThrow(/badslug1/);
  });

  it('fails when two cards pin the same slug', async () => {
    const a = card('c1', 'p1', 'A', { metadata: { site: { slug: 'same' } } });
    const b = card('c2', 'p2', 'B', { metadata: { site: { slug: 'same' } } });
    await expect(run([a, b])).rejects.toThrow(/same/);
  });

  it('a pinned slug wins over another card whose title slugifies the same (that one gets -<id>)', async () => {
    const pinned = card('zz000002', 'p1', 'Other', { metadata: { site: { slug: 'foo' } } });
    const natural = card('aa000001', 'p2', 'Foo');
    await run([pinned, natural]);
    expect((await readdir(join(root, 'src/content/projects'))).sort()).toEqual(['foo-aa000001.md', 'foo.md']);
    expect(await read('src/content/projects/foo.md')).toContain('brainId: "zz000002"');
  });
});

describe('logs of retired cards are skipped with a warning', () => {
  it.each([['archived'], ['cancelled'], ['superseded']])('card %s: a log in its Brain project is skipped', async (status) => {
    const result = await run([card('c1', 'electronics', 'Bench Scope', { status }), card('c2', 'hindsight', 'Hindsight'), log('l1', 'electronics', 'Up')]);
    expect(await readdir(logsDir())).toEqual([]); // keep.md was stale and is gone; no log written
    expect(result.logs).toBe(0);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/l1.*electronics|l1.*bench-scope/);
  });

  it('card no longer public: a log with an explicit project:<slug> is skipped', async () => {
    const retired = card('c1', 'electronics', 'Bench Scope', { tags: ['site-project'] });
    const l = log('l1', 'other', 'Up', { tags: ['public', 'site-log', 'project:bench-scope'] });
    const result = await run([retired, card('c2', 'hindsight', 'Hindsight'), l]);
    expect(result.logs).toBe(0);
    expect(result.warnings).toEqual([expect.stringMatching(/l1.*bench-scope/)]);
  });

  it('a retired card with a pinned slug is still known by that slug', async () => {
    const retired = card('c1', 'electronics', 'Renamed', { status: 'archived', metadata: { site: { slug: 'bench-scope' } } });
    const l = log('l1', 'other', 'Up', { tags: ['public', 'site-log', 'project:bench-scope'] });
    await expect(run([retired, l])).resolves.toMatchObject({ logs: 0 });
  });

  it('a live card in the same Brain project wins over a retired one', async () => {
    const result = await run([card('c1', 'electronics', 'Old', { status: 'archived' }), card('c2', 'electronics', 'New'), log('l1', 'electronics', 'Up')]);
    expect(await read('src/content/logs/2026-12-01-up.md')).toContain('project: "new"\n');
    expect(result.warnings).toEqual([]);
  });

  it('a retired card is never exported and its body is not linted', async () => {
    const retired = card('c1', 'electronics', 'Old', { tags: ['site-project'], body: 'Private notes at 10.1.2.3\n' });
    await expect(run([retired, card('c2', 'hindsight', 'Hindsight')])).resolves.toMatchObject({ projects: 1 });
    expect(existsSync(join(root, 'src/content/projects/old.md'))).toBe(false);
  });
});

describe('only real cards count as retired', () => {
  it('a non-public site-project note not titled "Project: …" does not turn a missing card into a skip', async () => {
    // Real Brain data: o1jzpgao is a status note in site-operations tagged site-project but not public.
    const note: Entry = { id: 'n1', project: 'electronics', title: '2026-10-23: cards written', tags: ['site-project', 'summary'] };
    const err = await run([note, card('c2', 'hindsight', 'Hindsight'), log('l1', 'electronics', 'Up')]).catch((e) => e);
    expect(String(err)).toMatch(/l1.*electronics/);
  });

  it('reads non-public entries minimally: stray notes are never fetched in full, retired cards only for their slug', async () => {
    const note: Entry = { id: 'n1', project: 'ops', title: 'Status note', tags: ['site-project'], body: 'secret-ish notes\n' };
    const retired = card('r1', 'electronics', 'Old', { tags: ['site-project'], metadata: { site: { slug: 'old-scope' } } });
    const l = log('l1', 'x', 'Up', { tags: ['public', 'site-log', 'project:old-scope'] });
    const result = await run([note, retired, card('c2', 'hindsight', 'Hindsight'), l]);
    expect(result.warnings).toEqual([expect.stringMatching(/l1.*old-scope/)]);
    expect(calls).not.toContain('/api/v2/entries/n1');
    expect(calls.filter((c) => c.startsWith('/api/v2/entries/r1/'))).toEqual([]); // no revisions etc. for retired cards
  });
});

describe('D1: project: tags are matched case-insensitively and validated', () => {
  it.each([
    ['Project:bench-scope', /l1.*Project:bench-scope.*lowercase|l1.*lowercase/],
    ['PROJECT:bench-scope', /l1.*lowercase/],
    ['project:', /l1.*empty/],
    ['project:Bench-Scope', /l1.*lowercase|l1.*invalid/],
  ])('tag %s fails closed instead of falling back to the Brain project', async (tag, message) => {
    const l = log('l1', 'electronics', 'Up', { tags: ['public', 'site-log', tag] });
    const err = await run([card('c1', 'electronics', 'Bench Scope'), l]).catch((e) => e);
    expect(String(err)).toMatch(message);
    expect(await readdir(logsDir())).toEqual(['keep.md']);
  });

  it('a wrong-case tag plus a proper one still counts as two tags', async () => {
    const l = log('l1', 'electronics', 'Up', { tags: ['public', 'site-log', 'project:bench-scope', 'Project:x'] });
    await expect(run([card('c1', 'electronics', 'Bench Scope'), l])).rejects.toThrow(/l1/);
  });
});

describe('D2: slug length is capped (pinned and title-derived), nothing written on failure', () => {
  const long = 'a'.repeat(101);
  beforeEach(async () => {
    await mkdir(join(root, 'src/content/projects'), { recursive: true });
    await writeFile(join(root, 'src/content/projects/existing.md'), 'keep me');
  });
  const untouched = async () => {
    expect(await readdir(join(root, 'src/content/projects'))).toEqual(['existing.md']);
    expect(await read('src/content/projects/existing.md')).toBe('keep me');
    expect(await readdir(logsDir())).toEqual(['keep.md']);
  };

  it('a 300-char pinned slug fails with a clear message', async () => {
    const c = card('c1', 'p', 'X', { metadata: { site: { slug: 'a'.repeat(300) } } });
    await expect(run([card('c0', 'q', 'Fine'), c])).rejects.toThrow(/c1.*slug.*(100|long)/);
    await untouched();
  });

  it('a card title whose slug is over 100 chars fails', async () => {
    await expect(run([card('c0', 'q', 'Fine'), card('c1', 'p', long)])).rejects.toThrow(/c1.*(100|long)/);
    await untouched();
  });

  it('a log title whose slug is over 100 chars fails', async () => {
    await expect(run([card('c0', 'p', 'Fine'), log('l1', 'p', long)])).rejects.toThrow(/l1.*(100|long)/);
    await untouched();
  });

  it('a post title (default path) over 100 chars fails', async () => {
    const post: Entry = { id: 'p1', project: 'writing', title: long, tags: ['public', 'site-post'] };
    await expect(run([card('c0', 'q', 'Fine'), post])).rejects.toThrow(/p1.*(100|long)/);
    await untouched();
  });

  it('100 chars is fine', async () => {
    await expect(run([card('c1', 'p', 'a'.repeat(100))])).resolves.toMatchObject({ projects: 1 });
  });
});

describe('D3: entries without a Brain project never match by project', () => {
  it('a log with no project and no tag fails closed, even next to a card without a project', async () => {
    const c = card('c1', 'p', 'Bench Scope');
    delete c.project;
    const l = log('l1', 'p', 'Up');
    delete l.project;
    const err = await run([c, l]).catch((e) => e);
    expect(String(err)).toMatch(/l1.*(no Brain project|project)/);
    expect(await readdir(logsDir())).toEqual(['keep.md']);
  });
});
