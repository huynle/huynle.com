/**
 * `npm run brain:lint`: pre-flight one candidate entry against the exporter's own rules (no network), so agents can
 * check a draft before saving it to Brain. The rules live in scripts/lib/brain-export.ts; these tests prove the CLI
 * and lintCandidate() reach them, not that the rules themselves are right (brain-export*.test.ts do that).
 */
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { lintCandidate, type Candidate } from '../scripts/lib/brain-export.ts';

const NOW = new Date('2026-12-10T18:00:00Z');
const lint = (c: Partial<Candidate> & { kind: Candidate['kind'] }) =>
  lintCandidate({ title: 'Hello world', body: 'A short public update.\n', tags: [], project: 'sprout', ...c }, NOW);
const rules = (r: ReturnType<typeof lintCandidate>) => r.findings.map((f) => f.rule);

describe('lintCandidate: shared safety lint', () => {
  it('a clean log has no findings and reports its URL', () => {
    const r = lint({ kind: 'log', tags: ['site-log'] });
    expect(r.findings).toEqual([]);
    expect(r.url).toBe('/log/2026-12-10-hello-world/');
  });

  it('flags private addresses, internal hosts and emails (rule names only, never the match)', () => {
    const r = lint({ kind: 'log', body: 'Moved it to 192.168.1.20 on nas.lan; ping me at a@b.com.' });
    expect(rules(r)).toEqual(['private-ipv4', 'internal-host', 'email']);
    expect(JSON.stringify(r)).not.toContain('192.168');
    expect(JSON.stringify(r)).not.toContain('nas.lan');
  });

  it('flags secrets and dangerous HTML, and lints the title and metadata.site too', () => {
    expect(rules(lint({ kind: 'log', body: 'api_key = sk-abcdefghijklmnopqrstuvwxyz0123456789' }))).toContain('secret-assignment');
    expect(rules(lint({ kind: 'log', body: 'Hi <script>alert(1)</script>' }))).toEqual(['raw-html']);
    expect(rules(lint({ kind: 'log', title: 'Moved to host.ts.net' }))).toEqual(['tailnet-host']);
    expect(rules(lint({ kind: 'log', metadata: { site: { summary: 'See 10.0.0.5' } } }))).toEqual(['private-ipv4']);
  });

  it('enforces the parser limits and the size cap before parsing', () => {
    expect(rules(lint({ kind: 'log', body: '&lt;'.repeat(2001) }))).toEqual(['parse-limit']);
    expect(rules(lint({ kind: 'post', project: 'writing', body: 'x'.repeat(257 * 1024) }))).toEqual(['size']);
  });
});

describe('lintCandidate: per-kind exporter rules', () => {
  it('validates metadata.site', () => {
    const r = lint({ kind: 'log', metadata: { site: { date: '2026-13-01' } } });
    expect(r.findings).toEqual([{ rule: 'metadata', message: 'metadata.site.date is invalid' }]);
  });

  it('logs: project: tag rules and a Brain project or tag', () => {
    expect(rules(lint({ kind: 'log', tags: ['site-log', 'Project:sprout'] }))).toEqual(['project-tag']);
    expect(rules(lint({ kind: 'log', tags: ['project:a', 'project:b'] }))).toEqual(['project-tag']);
    expect(rules(lint({ kind: 'log', tags: ['project:Bad_Slug'] }))).toEqual(['project-tag']);
    expect(rules(lint({ kind: 'log', project: undefined }))).toEqual(['brain-project']);
    expect(lint({ kind: 'log', project: undefined, tags: ['project:sprout'] }).findings).toEqual([]);
    expect(rules(lint({ kind: 'log', title: 'x'.repeat(101) }))).toEqual(['slug']);
    expect(lint({ kind: 'log', metadata: { site: { date: '2026-11-30' } } }).url).toBe('/log/2026-11-30-hello-world/');
  });

  it('cards: Project: title, slug pin rules, URL', () => {
    expect(rules(lint({ kind: 'card', title: 'Sprout' }))).toEqual(['card-title']);
    expect(rules(lint({ kind: 'card', title: 'Project: Sprout', metadata: { site: { slug: 'Bad Slug' } } }))).toEqual(['metadata']);
    expect(rules(lint({ kind: 'card', title: 'Project: Sprout', metadata: { site: { slug: 'index' } } }))).toEqual(['metadata']);
    expect(rules(lint({ kind: 'card', title: `Project: ${'y'.repeat(101)}` }))).toEqual(['slug']);
    const ok = lint({ kind: 'card', title: 'Project: Sprout App', metadata: { site: { slug: 'sprout' } } });
    expect(ok).toEqual({ findings: [], url: '/projects/sprout/' });
    expect(lint({ kind: 'card', title: 'Project: Sprout App' }).url).toBe('/projects/sprout-app/');
  });

  it('posts and wiki pages: Brain project and path rules, URL', () => {
    expect(rules(lint({ kind: 'post', project: 'sprout' }))).toEqual(['brain-project']);
    expect(lint({ kind: 'post', project: 'writing' })).toEqual({ findings: [], url: '/posts/hello-world/' });
    expect(rules(lint({ kind: 'post', project: 'writing', metadata: { site: { section: 'wiki' } } }))).toEqual(['path']);
    expect(rules(lint({ kind: 'wiki', project: 'wiki', metadata: { site: { path: 'notes/x' } } }))).toEqual(['path']);
    expect(lint({ kind: 'wiki', project: 'wiki' }).url).toBe('/posts/wiki/hello-world/');
  });

  it('now: only the shared lint', () => {
    expect(lint({ kind: 'now', project: 'assistant' })).toEqual({ findings: [], url: '/now/' });
  });
});

describe('npm run brain:lint (CLI)', () => {
  const run = (stdin: string) =>
    spawnSync(process.execPath, ['scripts/brain-lint.ts'], { input: stdin, encoding: 'utf8', cwd: process.cwd() });

  it('exits 0 and prints JSON for a clean candidate', () => {
    const r = run(JSON.stringify({ kind: 'log', title: 'Hello', body: 'Fine.', tags: ['site-log'], project: 'sprout' }));
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.ok).toBe(true);
    expect(out.findings).toEqual([]);
    expect(out.url).toMatch(/^\/log\/\d{4}-\d{2}-\d{2}-hello\/$/);
  });

  it('exits 1 with the findings on stdout', () => {
    const r = run(JSON.stringify({ kind: 'log', title: 'Hello', body: 'On 10.1.2.3', project: 'sprout' }));
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, findings: [{ rule: 'private-ipv4' }] });
    expect(r.stdout).not.toContain('10.1.2.3');
  });

  it('exits 2 on unusable input (bad JSON, unknown kind, missing title/body)', () => {
    expect(run('not json').status).toBe(2);
    expect(run(JSON.stringify({ kind: 'tweet', title: 'a', body: 'b' })).status).toBe(2);
    expect(run(JSON.stringify({ kind: 'log', body: 'b' })).status).toBe(2);
    expect(run(JSON.stringify({ kind: 'log', title: 'a', body: 'b', tags: 'x' })).status).toBe(2);
  });

  it('refuses more than 1 MiB of input with exit 2, without reading the rest', () => {
    const just = JSON.stringify({ kind: 'log', title: 'a', body: 'b', project: 'p' });
    expect(run(just + ' '.repeat(1024 * 1024 - just.length)).status).toBe(0);
    const big = run(just + ' '.repeat(1024 * 1024 - just.length + 1));
    expect(big.status).toBe(2);
    expect(big.stderr).toContain('1 MiB');
    const huge = run('x'.repeat(64 * 1024 * 1024));
    expect(huge.status).toBe(2);
  });

  it('an internal error exits 4 (lint unavailable), not 1 (findings)', () => {
    // Break slugify inside the CLI process only, so lintCandidate throws an unexpected error.
    const preload = 'data:text/javascript,String.prototype.normalize=()=>{throw new Error("boom")}';
    const r = spawnSync(process.execPath, ['--import', preload, 'scripts/brain-lint.ts'], {
      input: JSON.stringify({ kind: 'log', title: 'Hello', body: 'Fine.', project: 'p' }),
      encoding: 'utf8',
    });
    expect(r.status).toBe(4);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('internal error');
  });
});
