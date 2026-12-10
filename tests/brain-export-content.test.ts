/**
 * Brain → site export of long-form content: posts (`public,site-post`), wiki pages (`public,site-wiki`) and
 * per-project logs (`public,site-log` + `project:<slug>`).
 */
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExportLintError, lintEntry, runExport, type BrainEntry } from '../scripts/lib/brain-export.ts';

const BASE = 'https://brain.example.test';
const TOKEN = 'test-token-not-a-secret';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]);
const SVG = new Uint8Array(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'));

type Entry = {
  id: string;
  /** Brain project; defaults by kind: site-post → writing, site-wiki → wiki, else `p`. */
  project?: string;
  title: string;
  status?: string;
  body: string;
  tags: string[];
  created?: string;
  updated?: string;
  metadata?: Record<string, unknown>;
};

type Attachment = { id: string; entry_id: string | null; media_type: string; bytes: Uint8Array<ArrayBuffer> };

/** Attachment att00001 (PNG) belongs to whichever entry the test says; defaults to the first entry referencing it. */
const defaultProject = (e: Entry) =>
  e.project ?? (e.tags.includes('site-post') ? 'writing' : e.tags.includes('site-wiki') ? 'wiki' : 'p');

/**
 * A tiny Brain v2 stand-in: tag filtering (all tags), one page, per-entry get, attachment metadata + content.
 * `listOverride` lets a test return entries for a tag query regardless of their tags (a misbehaving server).
 */
function fakeBrain(entries: Entry[], opts: { attachments?: Attachment[]; listOverride?: (tags: string) => Entry[] | undefined } = {}) {
  const calls: string[] = [];
  const owner = entries.find((e) => e.body.includes('att00001'))?.id ?? null;
  const attachments = opts.attachments ?? [{ id: 'att00001', entry_id: owner, media_type: 'image/png', bytes: PNG }];
  const v2 = (e: Entry) => ({
    id: e.id,
    project: defaultProject(e),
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
      const tags = url.searchParams.get('tags') ?? '';
      const want = tags.split(',').filter(Boolean);
      const items = (opts.listOverride?.(tags) ?? entries.filter((e) => want.every((t) => e.tags.includes(t)))).map(v2);
      return Response.json({ items, next_cursor: null });
    }
    // One revision per entry (revision 1 at updated_at): the content date equals the entry date.
    const rm = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)\/revisions(?:\/(\d+))?$/);
    const re = rm && entries.find((x) => x.id === decodeURIComponent(rm[1]));
    if (re && rm) {
      if (!rm[2]) return Response.json({ items: [{ revision: 1, created_at: v2(re).updated_at, created_by: 'u', note: null, title: re.title }], next_cursor: null });
      return Response.json({ entry_id: re.id, revision: 1, created_at: v2(re).updated_at, created_by: 'u', note: null, snapshot: { ...v2(re), body: re.body ?? 'Text.\n', metadata: re.metadata ?? {} } });
    }
    const m = url.pathname.match(/^\/api\/v2\/entries\/([^/]+)$/);
    if (m) {
      const e = entries.find((x) => x.id === decodeURIComponent(m[1]));
      if (e) return Response.json({ ...v2(e), body: e.body, metadata: e.metadata ?? {} });
    }
    const am = url.pathname.match(/^\/api\/v2\/attachments\/([^/]+)(\/content)?$/);
    const att = am && attachments.find((a) => a.id === decodeURIComponent(am[1]));
    if (att && am[2]) return new Response(att.bytes, { headers: { 'content-type': att.media_type } });
    if (att) return Response.json({ id: att.id, entry_id: att.entry_id, media_type: att.media_type, project: 'p' });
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
const run = (entries: Entry[], opts?: Parameters<typeof fakeBrain>[1]) =>
  runExport({ root, baseUrl: BASE, token: TOKEN, fetch: fakeBrain(entries, opts).fn });
const untouched = () => existsSync(join(root, 'src/content/posts/old/deep/gone.md'));
const post = (over: Partial<Entry> = {}): Entry => ({ id: 'post9999', title: 'Probe', tags: ['public', 'site-post'], body: 'Text.\n', ...over });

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

  it('fails closed when a log has several project: tags (no tag: resolved by Brain project, see brain-export-logs)', async () => {
    await expect(run([CARD, log({ tags: ['public', 'site-log', 'project:bench-scope', 'project:other'] })])).rejects.toThrow(/log00001/);
  });

  it('gives colliding log slugs a stable id suffix and deletes stale logs', async () => {
    await mkdir(join(root, 'src/content/logs'), { recursive: true });
    await writeFile(join(root, 'src/content/logs/2020-01-01-old.md'), 'x');
    const result = await run([CARD, log(), log({ id: 'log00002', body: 'Same title, no image.\n' })]);
    expect((await readdir(join(root, 'src/content/logs'))).sort()).toEqual([
      '2026-12-01-first-light-log00002.md',
      '2026-12-01-first-light.md',
    ]);
    expect(result.deleted).toContain('src/content/logs/2020-01-01-old.md');
  });
});

describe('hardening: raw HTML in bodies (fail closed)', () => {
  it.each([
    ['<script>alert(1)</script>'],
    ['<SCRIPT src="https://evil.example/x.js"></SCRIPT>'],
    ['<style>body{display:none}</style>'],
    ['<iframe src="https://evil.example"></iframe>'],
    ['<object data="x.swf"></object>'],
    ['<embed src="x.swf">'],
    ['[click](javascript:alert(1))'],
    ['<a href="JavaScript:alert(1)">x</a>'],
    ['<img src="x.png" onerror="alert(1)">'],
    ['<div\n  onmouseover=go()>hi</div>'],
    // Bypasses found by the second verify: all must be caught on the parsed Markdown, not by regexes.
    ['<meta http-equiv="refresh" content="0;url=https://evil.example">'],
    ['Text\n    ```\n<script src="https://evil.example/x.js"></script>\n<iframe src="https://evil.example"></iframe>'],
    ['x <img src="a>b" onerror="alert(1)"> y'],
    ['[x][r]\n\n[r]: jav&#x61;script:alert(1)'],
    ['[y](<java\tscript:alert(1)>)'],
    ['<a href="java&#9;script:alert(1)">z</a>'],
    ['<svg onload="alert(1)"><circle r="1"/></svg>'],
    ['<form action="https://evil.example"><input name="q"></form>'],
    ['<base href="https://evil.example/">'],
    ['<link rel="stylesheet" href="https://evil.example/x.css">'],
    ['<math><mi>x</mi></math>'],
    ['[a](data:text/html,x)'],
    ['<img src="data:image/svg+xml,x">'],
  ])('rejects %s', async (html) => {
    const err = await run([post({ body: `Intro.\n\n${html}\n` })]).catch((e) => e);
    expect(err).toBeInstanceOf(ExportLintError);
    expect(err.findings).toEqual([{ id: 'post9999', rule: 'raw-html' }]);
    expect(untouched()).toBe(true);
  });

  it('allows harmless raw HTML and code samples that mention scripts', () => {
    const body = [
      '<div align="center"><img src="https://example.org/a.png" alt="a"></div>',
      '<details><summary>More</summary>Hidden.</details>',
      'Use `<script>` tags and `onclick=` handlers sparingly; the javascript: scheme is bad.',
      '```html',
      '<script>console.log(1)</script><style>a{}</style><p onclick="x()">',
      '    ```',
      '<iframe src="https://x.example"></iframe> still inside the fence',
      '```',
      '    <script>indented code</script>',
      'The style of this toolhead, a online= flag, data-on="x".',
    ].join('\n\n'); // blank lines: a line right under raw HTML would belong to the HTML block (real markup)
    const e = { id: 'ok000001', title: 'Ok', status: 'active', content: body, modified: '', tags: [] } as BrainEntry;
    expect(lintEntry(e)).toEqual([]);
  });
});

describe('hardening: path collisions after the -<id> suffix', () => {
  it('fails when an auto-suffixed path equals another explicit path', async () => {
    const entries = [
      post({ id: 'aa000001', title: 'Foo', metadata: { site: { path: 'foo' } } }),
      post({ id: 'zz', title: 'Foo' }),
      post({ id: 'bb000002', title: 'Bar', metadata: { site: { path: 'foo-zz' } } }),
    ];
    await expect(run(entries)).rejects.toThrow(/foo-zz/);
    expect(untouched()).toBe(true);
  });
});

describe('hardening: attachments', () => {
  it('downloads only attachments that belong to the referencing entry', async () => {
    const thief = post({ id: 'thief001', body: 'x\n\n![s](attachment:att00001)\n' });
    const err = await run([thief], {
      attachments: [{ id: 'att00001', entry_id: 'someone-else', media_type: 'image/png', bytes: PNG }],
    }).catch((e) => e);
    expect(String(err)).toMatch(/thief001.*att00001|att00001.*thief001/);
    expect(untouched()).toBe(true);
  });

  it('rejects an unattached attachment', async () => {
    const e = post({ id: 'loose001', body: '![s](attachment:att00001)\n' });
    await expect(run([e], { attachments: [{ id: 'att00001', entry_id: null, media_type: 'image/png', bytes: PNG }] })).rejects.toThrow(/loose001/);
  });

  it('rejects SVG attachments', async () => {
    const e = post({ id: 'svg00001', body: '![s](attachment:att00001)\n' });
    await expect(
      run([e], { attachments: [{ id: 'att00001', entry_id: 'svg00001', media_type: 'image/svg+xml', bytes: SVG }] }),
    ).rejects.toThrow(/svg|image/i);
    expect(existsSync(join(root, 'src/assets/brain'))).toBe(false);
  });

  it('accepts a content URL on the BRAIN_URL host', async () => {
    const e = post({ id: 'url00001', body: `![s](${BASE}/api/v2/attachments/att00001/content)\n` });
    await run([e], { attachments: [{ id: 'att00001', entry_id: 'url00001', media_type: 'image/png', bytes: PNG }] });
    expect(await read('src/content/posts/probe.md')).toContain('![s](../../assets/brain/att00001.png)');
  });

  it.each([
    ['https://brain.evil.example/api/v2/attachments/att00001/content'],
    ['https://brain.example.test.evil.example/api/v2/attachments/att00001/content'],
    [`${BASE}/api/v1/attachments/att00001/content`],
  ])('rejects attachment URL %s that is not BRAIN_URL /api/v2', async (u) => {
    const e = post({ id: 'url00002', body: `![s](${u})\n` });
    await expect(run([e], { attachments: [{ id: 'att00001', entry_id: 'url00002', media_type: 'image/png', bytes: PNG }] })).rejects.toThrow(/url00002/);
    expect(untouched()).toBe(true);
  });
});

describe('hardening: size and regex cost', () => {
  it('rejects an entry whose body + metadata exceed 256 KiB', async () => {
    const big = post({ id: 'big00001', body: 'word '.repeat(53_000) });
    await expect(run([big])).rejects.toThrow(/big00001.*(size|KiB)/);
    const bigMeta = post({ id: 'big00002', metadata: { site: { summary: 'x'.repeat(270_000) } } });
    await expect(run([bigMeta])).rejects.toThrow(/big00002/);
    expect(untouched()).toBe(true);
  });

  it('lints a 100 KB a.a.a… body in under a second', () => {
    for (const content of ['a.'.repeat(50_000), 'a-'.repeat(50_000) + '.lan', 'a'.repeat(100_000)]) {
      const t0 = performance.now();
      lintEntry({ id: 'slow0001', title: 't', status: 'active', content, modified: '', tags: [] });
      expect(performance.now() - t0).toBeLessThan(1000);
    }
  });
});

describe('hardening: re-check what the server returned', () => {
  it('fails when a returned entry lacks the queried tags', async () => {
    const sneaky = post({ id: 'sneak001', tags: ['site-post'] }); // no `public`
    const err = await run([sneaky], { listOverride: (t) => (t === 'public,site-post' ? [sneaky] : undefined) }).catch((e) => e);
    expect(String(err)).toMatch(/sneak001.*public/);
    expect(untouched()).toBe(true);
  });

  it('only exports site-post entries from project writing and site-wiki entries from project wiki', async () => {
    await expect(run([post({ id: 'wrong001', project: 'hindsight' })])).rejects.toThrow(/wrong001.*writing/);
    const wiki = { id: 'wrong002', title: 'W', tags: ['public', 'site-wiki'], body: 'x\n', project: 'writing' };
    await expect(run([wiki])).rejects.toThrow(/wrong002.*wiki/);
    expect(untouched()).toBe(true);
  });

  it('accepts site-log entries from any project', async () => {
    const card = { id: 'card0001', title: 'Project: Bench Scope', body: 'S.\n', tags: ['public', 'site-project'], project: 'electronics' };
    const log = { id: 'log00009', title: 'Up', tags: ['public', 'site-log', 'project:bench-scope'], body: 'Hi.\n', project: 'electronics' };
    await expect(run([card, log])).resolves.toMatchObject({ logs: 1 });
  });
});

describe('hardening round 3: linear-time lint on pathological Markdown', () => {
  it.each([
    ['backticks', '`'.repeat(256 * 1024)],
    ['tildes', '~'.repeat(256 * 1024)],
    ['newlines', '\n'.repeat(256 * 1024)],
    ['[ lines', '[\n'.repeat(128 * 1024)],
    ['fence lines', '```\n'.repeat(64 * 1024)],
    ['link defs', '[a]: <'.repeat(40 * 1024)],
  ])('%s (256 KiB) lints in under a second', (_name, content) => {
    const t0 = performance.now();
    lintEntry({ id: 'perf0001', title: 't', status: 'active', content, modified: '', tags: [] });
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe('hardening round 3: suffixed names of cards and logs never collide', () => {
  const card = (id: string, title: string): Entry => ({ id, title: `Project: ${title}`, body: 'S.\n', tags: ['public', 'site-project'], project: 'x' });
  const log = (id: string, title: string): Entry => ({
    id, title, body: 'Hi.\n', tags: ['public', 'site-log', 'project:foo'], created: '2026-12-01T09:00:00Z', project: 'x',
  });

  it.each([
    ['ids in this order', ['aaaa0001', 'cccc0003', 'bbbb']],
    ['ids in the other order', ['aaaa0001', 'bbbb0002', 'bbbb']],
  ])('fails for cards Foo / Foo bbbb / Foo(id bbbb) — %s', async (_n, [a, b, c]) => {
    await mkdir(join(root, 'src/content/projects'), { recursive: true });
    await writeFile(join(root, 'src/content/projects/keep.md'), 'x');
    const err = await run([card(a, 'Foo'), card(b, 'Foo bbbb'), card(c, 'Foo')]).catch((e) => e);
    expect(String(err)).toMatch(/foo-bbbb/);
    expect(await readdir(join(root, 'src/content/projects'))).toEqual(['keep.md']);
  });

  it('fails for logs Foo / Foo bbbb / Foo(id bbbb) on the same day', async () => {
    await mkdir(join(root, 'src/content/logs'), { recursive: true });
    await writeFile(join(root, 'src/content/logs/keep.md'), 'x');
    const err = await run([card('card0001', 'Foo'), log('aaaa0001', 'Foo'), log('cccc0003', 'Foo bbbb'), log('bbbb', 'Foo')]).catch((e) => e);
    expect(String(err)).toMatch(/2026-12-01-foo-bbbb/);
    expect(await readdir(join(root, 'src/content/logs'))).toEqual(['keep.md']);
  });
});

describe('hardening round 3: reference-style attachment images', () => {
  it('downloads and rewrites ![a][r] + [r]: attachment:<id>, leaving no attachment: URL', async () => {
    const e = post({ id: 'ref00001', body: 'Look:\n\n![A photo][r]\n\n[r]: attachment:att00001 "Cap"\n' });
    await run([e], { attachments: [{ id: 'att00001', entry_id: 'ref00001', media_type: 'image/png', bytes: PNG }] });
    const text = await read('src/content/posts/probe.md');
    expect(text).toContain('![A photo][r]');
    expect(text).toContain('[r]: ../../assets/brain/att00001.png "Cap"');
    expect(text).not.toContain('attachment:');
    expect(existsSync(join(root, 'src/assets/brain/att00001.png'))).toBe(true);
  });

  it('rewrites only the URL, not the same text in alt or title', async () => {
    const e = post({ id: 'ref00002', body: '![attachment:att00001](attachment:att00001 "attachment:att00001")\n' });
    await run([e], { attachments: [{ id: 'att00001', entry_id: 'ref00002', media_type: 'image/png', bytes: PNG }] });
    expect(await read('src/content/posts/probe.md')).toContain(
      '![attachment:att00001](../../assets/brain/att00001.png "attachment:att00001")',
    );
  });

  it.each([
    ['a link to an attachment', '[doc](attachment:att00001)\n'],
    ['a link reference to an attachment definition', '[doc][r]\n\n[r]: attachment:att00001\n'],
    ['a raw <img> with an attachment: src', '<img src="attachment:att00001">\n'],
  ])('fails on %s', async (_n, body) => {
    const e = post({ id: 'ref00003', body });
    await expect(
      run([e], { attachments: [{ id: 'att00001', entry_id: 'ref00003', media_type: 'image/png', bytes: PNG }] }),
    ).rejects.toThrow(/ref00003/);
    expect(untouched()).toBe(true);
  });

  it('ignores attachment: text inside code (no download, code kept verbatim)', async () => {
    const body = 'Write `![x](attachment:zzz)` in Brain.\n\n```md\n![y](attachment:yyy)\n```\n';
    await run([post({ id: 'ref00004', body })]);
    expect(await read('src/content/posts/probe.md')).toContain(body.trimEnd());
    expect(existsSync(join(root, 'src/assets/brain'))).toBe(false);
  });
});

describe('hardening round 3: only wiki entries may be wiki pages', () => {
  it.each([[{ section: 'wiki' }], [{ path: 'wiki/sneaky' }]])('a writing post with %o fails', async (site) => {
    await expect(run([post({ id: 'wik00001', metadata: { site } })])).rejects.toThrow(/wik00001.*wiki/);
    expect(untouched()).toBe(true);
  });
});
