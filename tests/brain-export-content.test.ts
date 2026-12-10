/**
 * Brain → site export of long-form content: posts (`public,site-post`), wiki pages (`public,site-wiki`) and
 * per-project logs (`public,site-log` + `project:<slug>`).
 */
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExportLintError, runExport } from '../scripts/lib/brain-export.ts';

const BASE = 'https://brain.example.test';
const TOKEN = 'test-token-not-a-secret';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]);

type Entry = {
  id: string;
  title: string;
  status?: string;
  body: string;
  tags: string[];
  created?: string;
  updated?: string;
  metadata?: Record<string, unknown>;
};

/** A tiny Brain v2 stand-in: tag filtering (all tags), one page, per-entry get, one PNG attachment. */
function fakeBrain(entries: Entry[]) {
  const calls: string[] = [];
  const v2 = (e: Entry) => ({
    id: e.id,
    project: 'p',
    type: 'walkthrough',
    title: e.title,
    status: e.status ?? 'active',
    tags: e.tags,
    created_at: e.created ?? '2026-11-01T10:00:00Z',
    updated_at: e.updated ?? '2026-11-02T10:00:00Z',
  });
  const fn = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (url.pathname === '/api/v2/entries') {
      const want = (url.searchParams.get('tags') ?? '').split(',').filter(Boolean);
      const items = entries.filter((e) => want.every((t) => e.tags.includes(t))).map(v2);
      return Response.json({ items, next_cursor: null });
    }
    const m = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)$/);
    if (m) {
      const e = entries.find((x) => x.id === decodeURIComponent(m[1]));
      if (e) return Response.json({ ...v2(e), body: e.body, metadata: e.metadata ?? {} });
    }
    if (url.pathname === '/api/v2/attachments/att00001/content') {
      return new Response(PNG, { headers: { 'content-type': 'image/png' } });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { fn, calls };
}

const CARD: Entry = {
  id: 'card0001',
  title: 'Project: Bench Scope',
  body: 'A tiny oscilloscope front-end.\n',
  tags: ['public', 'site-project'],
};

let root: string;
const read = (rel: string) => readFile(join(root, rel), 'utf8');
const run = (entries: Entry[]) => runExport({ root, baseUrl: BASE, token: TOKEN, fetch: fakeBrain(entries).fn });

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'brain-content-'));
  await mkdir(join(root, 'src/content/posts/old/deep'), { recursive: true });
  await writeFile(join(root, 'src/content/posts/draft-example.md'), '---\ntitle: Draft\n---\n');
  await writeFile(join(root, 'src/content/posts/old/deep/gone.md'), '---\ntitle: Gone\n---\n');
  await writeFile(join(root, 'src/content/now.md'), '---\nupdated: 2026-01-01\n---\n\nPlaceholder.\n');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('posts (public,site-post)', () => {
  it('writes the post at metadata.site.path with front matter from metadata and the body verbatim', async () => {
    const post: Entry = {
      id: 'post0001',
      title: 'Setting up Proxmox on R720',
      tags: ['public', 'site-post', 'homelab'],
      body: '# Heading kept\n\nPlan is to run Proxmox.\n\n![Rack](attachment:att00001 "The rack")\n',
      metadata: {
        site: {
          path: 'projs/homelab/f-nyvam902',
          section: 'projs',
          date: '2022-06-05',
          lastmod: '2023-08-31',
          summary: 'Plan is to have server run Proxmox…',
          tags: ['nvme', 'install'],
          projectTopics: ['homelab'],
          legacyPath: '/projs/homelab/f-nyvam902.html',
        },
        source: 'src/content/posts/projs/homelab/f-nyvam902.md',
      },
    };
    const result = await run([post]);
    expect(await read('src/content/posts/projs/homelab/f-nyvam902.md')).toBe(
      [
        '---',
        'title: "Setting up Proxmox on R720"',
        'date: 2022-06-05',
        'lastmod: 2023-08-31',
        'summary: "Plan is to have server run Proxmox…"',
        'section: projs',
        'tags: ["nvme","install"]',
        'projectTopics: ["homelab"]',
        'legacyPath: "/projs/homelab/f-nyvam902.html"',
        'brainId: "post0001"',
        '---',
        '',
        '# Heading kept',
        '',
        'Plan is to run Proxmox.',
        '',
        '![Rack](../../../../assets/brain/att00001.png "The rack")',
        '',
      ].join('\n'),
    );
    expect(new Uint8Array(await readFile(join(root, 'src/assets/brain/att00001.png')))).toEqual(PNG);
    expect(result.posts).toBe(1);
  });

  it('defaults path, section, date and summary when metadata.site is missing', async () => {
    const post: Entry = {
      id: 'post0002',
      title: 'Hello, New Site!',
      tags: ['public', 'site-post'],
      created: '2026-10-20T08:00:00Z',
      body: 'First **paragraph** here.\n\nSecond.\n',
    };
    await run([post]);
    expect(await read('src/content/posts/hello-new-site.md')).toBe(
      '---\ntitle: "Hello, New Site!"\ndate: 2026-10-20\nsummary: "First paragraph here."\nbrainId: "post0002"\n---\n\n' +
        'First **paragraph** here.\n\nSecond.\n',
    );
  });

  it('renders archived and categories, and puts a post into a section directory by default', async () => {
    const post: Entry = {
      id: 'post0003',
      title: 'Moab',
      tags: ['public', 'site-post'],
      body: 'Desert.\n',
      metadata: { site: { section: 'traveling', date: '2012-06-19', archived: true, categories: ['Trips'], adventureTopics: ['photography'] } },
    };
    await run([post]);
    const text = await read('src/content/posts/traveling/moab.md');
    expect(text).toContain('section: traveling\n');
    expect(text).toContain('adventureTopics: ["photography"]\n');
    expect(text).toContain('categories: ["Trips"]\n');
    expect(text).toContain('archived: true\n');
  });

  it('exports only published statuses (draft, archived, cancelled are skipped)', async () => {
    const mk = (id: string, status: string): Entry => ({ id, title: `T ${id}`, status, tags: ['public', 'site-post'], body: 'x\n' });
    const result = await run([mk('a1', 'active'), mk('a2', 'completed'), mk('a3', 'draft'), mk('a4', 'archived'), mk('a5', 'cancelled')]);
    expect(result.posts).toBe(2);
    expect((await readdir(join(root, 'src/content/posts'))).sort()).toEqual(['draft-example.md', 't-a1.md', 't-a2.md']);
  });

  it('owns src/content/posts: deletes stale files and empty dirs, keeps the draft-example fixture', async () => {
    const result = await run([]);
    expect(result.deleted).toContain('src/content/posts/old/deep/gone.md');
    expect(existsSync(join(root, 'src/content/posts/old'))).toBe(false);
    expect(await readdir(join(root, 'src/content/posts'))).toEqual(['draft-example.md']);
  });

  it('fails closed on invalid metadata (bad date, unsafe path, unknown section) before writing anything', async () => {
    for (const site of [{ date: '06/05/2022' }, { path: '../escape' }, { path: 'a//b' }, { section: 'nope' }, { path: 'draft-example' }]) {
      const post: Entry = { id: 'bad00001', title: 'Bad', tags: ['public', 'site-post'], body: 'x\n', metadata: { site } };
      await expect(run([post])).rejects.toThrow(/bad00001/);
      expect(existsSync(join(root, 'src/content/posts/old/deep/gone.md'))).toBe(true);
    }
  });

  it('fails closed when two entries claim the same explicit path', async () => {
    const mk = (id: string): Entry => ({ id, title: id, tags: ['public', 'site-post'], body: 'x\n', metadata: { site: { path: 'same/path' } } });
    await expect(run([mk('dup00001'), mk('dup00002')])).rejects.toThrow(/same\/path/);
  });

  it('lints metadata too: a private address in the summary blocks the export', async () => {
    const post: Entry = { id: 'leak0001', title: 'Leak', tags: ['public', 'site-post'], body: 'ok\n', metadata: { site: { summary: 'see 10.1.2.3' } } };
    const err = await run([post]).catch((e) => e);
    expect(err).toBeInstanceOf(ExportLintError);
    expect(err.findings).toEqual([{ id: 'leak0001', rule: 'private-ipv4' }]);
    expect(existsSync(join(root, 'src/content/posts/old/deep/gone.md'))).toBe(true);
  });
});

describe('wiki (public,site-wiki)', () => {
  it('writes wiki pages under wiki/ with section wiki', async () => {
    const page: Entry = { id: 'wiki0001', title: 'Git Workflow', tags: ['public', 'site-wiki'], body: 'Merging.\n', metadata: { site: { date: '2016-09-30' } } };
    const result = await run([page]);
    const text = await read('src/content/posts/wiki/git-workflow.md');
    expect(text).toContain('section: wiki\n');
    expect(result.wiki).toBe(1);
  });

  it('keeps a legacy wiki path and rejects a path outside wiki/', async () => {
    const ok: Entry = { id: 'wiki0002', title: 'Rigol', tags: ['public', 'site-wiki'], body: 'x\n', metadata: { site: { path: 'wiki/31bk9lkw', date: '2024-12-02' } } };
    await run([ok]);
    expect(existsSync(join(root, 'src/content/posts/wiki/31bk9lkw.md'))).toBe(true);
    const bad: Entry = { ...ok, id: 'wiki0003', metadata: { site: { path: 'projs/x', date: '2024-12-02' } } };
    await expect(run([bad])).rejects.toThrow(/wiki0003/);
  });
});

describe('project logs (public,site-log + project:<slug>)', () => {
  const log = (over: Partial<Entry> = {}): Entry => ({
    id: 'log00001',
    title: 'First light',
    tags: ['public', 'site-log', 'project:bench-scope'],
    created: '2026-12-01T09:30:00Z',
    body: '# First light\n\nThe scope showed a **sine** wave.\n\n![Trace](attachment:att00001)\n',
    ...over,
  });

  it('writes src/content/logs/<date>-<slug>.md linked to the project card', async () => {
    const result = await run([CARD, log()]);
    expect(await read('src/content/logs/2026-12-01-first-light.md')).toBe(
      '---\ntitle: "First light"\ndate: 2026-12-01\nproject: "bench-scope"\nsummary: "The scope showed a sine wave."\nbrainId: "log00001"\n---\n\n' +
        'The scope showed a **sine** wave.\n\n![Trace](../../assets/brain/att00001.png)\n',
    );
    expect(result.logs).toBe(1);
  });

  it('uses metadata.site.date and summary when given', async () => {
    await run([CARD, log({ metadata: { site: { date: '2026-11-30', summary: 'Custom.' } } })]);
    const text = await read('src/content/logs/2026-11-30-first-light.md');
    expect(text).toContain('summary: "Custom."\n');
  });

  it('fails closed when project:<slug> has no public project card', async () => {
    await mkdir(join(root, 'src/content/logs'), { recursive: true });
    await writeFile(join(root, 'src/content/logs/keep.md'), 'x');
    const err = await run([CARD, log({ tags: ['public', 'site-log', 'project:nope'] })]).catch((e) => e);
    expect(String(err)).toMatch(/log00001.*nope|nope.*log00001/);
    expect(existsSync(join(root, 'src/content/logs/keep.md'))).toBe(true);
  });

  it('fails closed when a log has no or several project: tags', async () => {
    await expect(run([CARD, log({ tags: ['public', 'site-log'] })])).rejects.toThrow(/log00001/);
    await expect(run([CARD, log({ tags: ['public', 'site-log', 'project:bench-scope', 'project:other'] })])).rejects.toThrow(/log00001/);
  });

  it('gives colliding log slugs a stable id suffix and deletes stale logs', async () => {
    await mkdir(join(root, 'src/content/logs'), { recursive: true });
    await writeFile(join(root, 'src/content/logs/2020-01-01-old.md'), 'x');
    const result = await run([CARD, log(), log({ id: 'log00002' })]);
    expect((await readdir(join(root, 'src/content/logs'))).sort()).toEqual([
      '2026-12-01-first-light-log00002.md',
      '2026-12-01-first-light.md',
    ]);
    expect(result.deleted).toContain('src/content/logs/2020-01-01-old.md');
  });
});
