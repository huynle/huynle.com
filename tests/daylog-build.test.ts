/**
 * Day logs through a REAL Blood site build (`huynle-site`): a scratch copy of the site gets a baseline post and the
 * same post with a day log built from a hostile corpus. Each hostile line is either rejected by addDayLog or ends up
 * as plain text in the day's list; the built page outside the inserted day block (prose incl. footnotes, ToC) is
 * byte-identical to the baseline, and inside it only the day heading and
 * ul/li/p/code/em/strong/del/a[href^=http|mailto] appear.
 * SKIP_BUILD_TESTS=1 skips it.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { addDayLog, DayLogRejected } from '../scripts/lib/daylog.ts';

const ROOT = join(__dirname, '..');
const DAY = '2026-12-11';
const BASE = [
  'Intro with a [docs] reference, a footnote[^1], and plain [evil] and [Logs] text.',
  '',
  '[docs]: https://example.com/docs',
  '',
  '## Logs',
  '',
  '### Sat 11/02/2024',
  '- started working, see [serialMux](https://www.ardu-badge.com/serialMux) and `flrig`',
  '',
  '### Sun 11/03/2024',
  '- more work',
  '',
  '## Parts',
  '- bolt',
  '',
  '[^1]: The original footnote.',
  '',
].join('\n');

const HOSTILE = [
  '## heading', '   ## indented heading', '\t## tab heading', '    ## four spaces', '```', '~~~js', 'Setext', '===', '---',
  'x <h2>mid</h2> y', '<table><tr><td>t</td></tr></table>', 'a <details><summary>s</summary>d</details>',
  '\\<details><summary>s</summary>', '<pre>p</pre> <blockquote>q</blockquote> <hr>', '[docs]: http://evil.example',
  '[evil]: https://evil.example', '[^1]: hijacked footnote', 'see [^1] and [^2]', '| a | b |', '|---|---|', '$$', 'x^2', '$$',
  'lazy', 'continuation line', '＃ fullwidth hash', 'zero\u200bwidth ## x', '\u200b## zero-width start', 'crlf line\r',
  '[ ] task', '[x] done', '- [ ] dash task', '> quote', '1. ordered', '* * *', '+ plus',
  '[click](javascript:alert(1))', 'see [docs] there', '![img](https://example.com/i.png)',
  'real [link](https://example.com/x) and `a<b` code and **bold** _em_ ~~del~~ <https://example.com/auto>',
];
const FRONT = (title: string) => `---\ntitle: "${title}"\ndate: 2024-09-29\nsummary: "Scratch page for the day-log build test."\nbrainId: "scratch"\n---\n\n`;

let dir: string | undefined;
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/** The prose of a built page: from the prose div to the first page-specific element after it. */
function prose(html: string): string {
  const start = html.indexOf('<div class="prose article__body">');
  // The prose div ends before the page-specific pager (adjacent posts), the ToC rail or the article end.
  const ends = ['<nav class="article__pager"', '<aside class="toc toc--rail"', '</article>'].map((m) => html.indexOf(m, start)).filter((i) => i > 0);
  return html.slice(start, Math.min(...ends));
}
const toc = (html: string) => [...html.matchAll(/<li class="toc__item[^"]*"><a class="toc__link" href="([^"]*)">([^<]*)<\/a><\/li>/g)].map((m) => `${m[1]} ${m[2]}`);

/** Cuts `<h3 id="fri-12112026">…</h3>\n<ul>…</ul>\n` (balanced ul) out of `html`; returns [rest, block]. */
function cutDay(html: string): [string, string] {
  const start = html.indexOf('<h3 id="fri-12112026">');
  if (start < 0) throw new Error('no day heading in the built page');
  let i = html.indexOf('<ul>', start);
  let depth = 0;
  const tag = /<\/?ul>/g;
  tag.lastIndex = i;
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    depth += m[0] === '<ul>' ? 1 : -1;
    if (depth === 0) {
      i = m.index + m[0].length;
      break;
    }
  }
  if (html[i] === '\n') i++;
  return [html.slice(0, start) + html.slice(i), html.slice(start, i)];
}

function ensureGeneratorBinary(): string {
  const bin = join(ROOT, 'target/huynle-site');
  if (existsSync(bin)) return bin;
  const pathEnv = `${join(homedir(), '.blood/bin')}:${process.env.PATH ?? ''}`;
  const built = spawnSync('blood', ['build', '-o', 'target/huynle-site'], {
    cwd: ROOT,
    env: { ...process.env, PATH: pathEnv },
    encoding: 'utf8',
  });
  expect(built.status, built.stderr.slice(-2000)).toBe(0);
  return bin;
}

describe.skipIf(process.env.SKIP_BUILD_TESTS === '1')('day log through a real blood-web build', () => {
  it('hostile lines are plain text in the day list or rejected; the rest of the page is byte-identical', () => {
    const accepted: string[] = [];
    const rejected: string[] = [];
    for (const line of HOSTILE) {
      try {
        addDayLog(BASE, DAY, line);
        accepted.push(line);
      } catch (err) {
        if (!(err instanceof DayLogRejected)) throw err;
        rejected.push(line);
      }
    }
    expect(rejected).toEqual(['[click](javascript:alert(1))', 'see [docs] there', '![img](https://example.com/i.png)']);
    const after = addDayLog(BASE, DAY, accepted.join('\n')).body;

    const bin = ensureGeneratorBinary();
    dir = mkdtempSync(join(tmpdir(), 'daylog-build-'));
    for (const p of ['src', 'public']) cpSync(join(ROOT, p), join(dir, p), { recursive: true });
    writeFileSync(join(dir, 'src/content/posts/zz-daylog-base.md'), FRONT('Daylog scratch') + BASE);
    writeFileSync(join(dir, 'src/content/posts/zz-daylog-after.md'), FRONT('Daylog scratch') + after);
    const b = spawnSync(bin, [join(dir, 'dist'), dir], { cwd: ROOT, encoding: 'utf8' });
    expect(b.status, b.stderr.slice(-2000)).toBe(0);

    const base = readFileSync(join(dir, 'dist/posts/zz-daylog-base/index.html'), 'utf8');
    const built = readFileSync(join(dir, 'dist/posts/zz-daylog-after/index.html'), 'utf8');
    const [rest, block] = cutDay(prose(built));
    expect(rest).toBe(prose(base));
    expect(toc(built).filter((t) => !t.startsWith('#fri-12112026 '))).toEqual(toc(base));
    expect(toc(built)).toContain('#fri-12112026 Fri 12/11/2026');

    // Inside the block: only the day heading, list markup, code and inline formatting; links only http(s)/mailto.
    const tags = new Set([...block.matchAll(/<([a-z0-9]+)[\s>]/g)].map((m) => m[1]));
    expect([...tags].filter((t) => !['h3', 'ul', 'li', 'p', 'code', 'em', 'strong', 'del', 'a'].includes(t))).toEqual([]);
    for (const m of block.matchAll(/<a\s[^>]*href="([^"]*)"/g)) expect(m[1]).toMatch(/^(https?:|mailto:)/);
    expect((block.match(/<h3[\s>]/g) ?? []).length).toBe(1);
    // Huy-style inline links and code spans still work.
    expect(block).toContain('<a href="https://example.com/x">link</a>');
    expect(block).toContain('<code>a&lt;b</code>');
  }, 120_000);
});
