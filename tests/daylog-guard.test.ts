/**
 * The day-log guard: escaping keeps Huy's inline links and code, and a structural ALLOWLIST on the parsed result
 * (same Markdown parser as the exporter lint) is the real protection. Anything outside the allowlist is rejected.
 */
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { addDayLog, checkDayLogShape, DayLogRejected, toBullets } from '../scripts/lib/daylog.ts';

const DAY = '2026-12-11';
const BASE = [
  'Intro with a [docs] reference, a footnote[^1], and plain [evil] text.',
  '',
  '[docs]: https://example.com/docs',
  '',
  '## Logs',
  '### Sat 11/02/2024',
  '- started working, see [serialMux](https://www.ardu-badge.com/serialMux) and `flrig`',
  '',
  '## Parts',
  '- bolt',
  '',
  '[^1]: The original footnote.',
  '',
].join('\n');
const DAY_HEADING = { depth: 3, text: 'Fri 12/11/2026' };
/** The base with `inserted` placed where a new day goes (before `## Parts`). */
const withDay = (inserted: string) => BASE.replace('\n## Parts', `### Fri 12/11/2026\n${inserted}\n## Parts`);
const reject = (after: string, expect: Parameters<typeof checkDayLogShape>[2] = { day: DAY_HEADING }) => {
  try {
    checkDayLogShape(BASE, after, expect);
  } catch (err) {
    if (err instanceof DayLogRejected) return err.message;
    throw err;
  }
  return null;
};

describe('escaping keeps links and code, defuses the rest', () => {
  it('mid-line HTML: every < is escaped except autolinks', () => {
    expect(toBullets('x <h2>mid</h2> y')).toEqual(['- x \\<h2>mid\\</h2> y']);
    expect(toBullets('a <details><summary>s</summary>')).toEqual(['- a \\<details>\\<summary>s\\</summary>']);
    expect(toBullets('\\<details><summary>s')).toEqual(['- \\<details>\\<summary>s']);
    expect(toBullets('see <https://example.com> or <mailto:me@example.com>')).toEqual(['- see <https://example.com> or <mailto:me@example.com>']);
  });

  it('a leading [ is escaped (definitions, task boxes) unless it starts an inline link; [^ anywhere', () => {
    expect(toBullets('[docs]: http://evil.example')).toEqual(['- \\[docs]: http://evil.example']);
    expect(toBullets('[ ] task\n[x] done')).toEqual(['- \\[ ] task', '- \\[x] done']);
    expect(toBullets('[^1]: hijacked\nsee [^1] here')).toEqual(['- \\[^1]: hijacked', '- see \\[^1] here']);
    expect(toBullets('[serialMux](https://www.ardu-badge.com/serialMux) works')).toEqual(['- [serialMux](https://www.ardu-badge.com/serialMux) works']);
  });

  it('code spans are left exactly as written', () => {
    expect(toBullets('run `a<b && [^1]` now')).toEqual(['- run `a<b && [^1]` now']);
    expect(toBullets('``x ` <y>`` and <z>')).toEqual(['- ``x ` <y>`` and \\<z>']);
  });
});

describe('checkDayLogShape: structural allowlist', () => {
  it('accepts a day heading + a list of text, emphasis, code, breaks and http(s)/mailto links', () => {
    expect(reject(withDay('- **bold** _em_ ~~del~~ `code` [a](https://a.example) <mailto:x@y.example> www.example.com'))).toBeNull();
    expect(reject(withDay('- a\n  - nested'))).toBeNull();
  });

  it.each([
    ['raw HTML', '- x <b>y</b>', /html/],
    ['an image', '- ![a](https://a.example/i.png)', /image/],
    ['a javascript: link', '- [x](javascript:alert(1))', /link URL/],
    ['a relative link', '- [x](/somewhere)', /link URL/],
    ['a task box', '- [ ] todo', /task/],
    ['a link definition', '- [z]: https://evil.example', /definition/],
    ['a footnote reference', '- see[^1]', /footnoteReference/],
    ['a reference to a page definition', '- see [docs]', /linkReference/],
    ['a nested heading', '- ## x', /heading/],
    ['a code block', '- a\n\n      code', /code/],
    ['an ordered list', '1. one', /ordered/],
  ])('rejects %s', (_n, inserted, why) => {
    expect(reject(withDay(inserted))).toMatch(why);
  });

  it('rejects a second block after the list, and a missing or wrong day heading', () => {
    expect(reject(withDay('- a\n\nparagraph'))).toMatch(/one list/);
    expect(reject(BASE.replace('\n## Parts', '- a\n\n## Parts'), { day: DAY_HEADING })).toMatch(/day heading/);
    expect(reject(withDay('- a').replace('### Fri', '## Fri'))).toMatch(/day heading/);
  });

  it('rejects any change outside the inserted block (definitions, footnotes, headings, text)', () => {
    expect(reject(withDay('- a').replace('plain [evil]', 'plain [evil2]'))).toMatch(/outside/);
    expect(reject(withDay('- a').replace('The original footnote.', 'Hijacked.'))).toMatch(/outside/);
    expect(reject(withDay('- a') + '\n[evil]: https://evil.example\n')).toMatch(/outside/);
  });

  it('accepts new items appended to the day list (no heading)', () => {
    const after = BASE.replace('`flrig`\n', '`flrig`\n- more [x](https://x.example)\n');
    expect(reject(after, {})).toBeNull();
    expect(reject(BASE.replace('`flrig`\n', '`flrig`\n- more <i>x</i>\n'), {})).toMatch(/html/);
  });

  it('a line-ending-only difference outside the block counts as no change (positions are ignored)', () => {
    expect(reject(withDay('- a'))).toBeNull();
  });
});

describe('addDayLog applies the guard', () => {
  it('real-style logs (inline links, code) pass', () => {
    const r = addDayLog(BASE, DAY, 'see [serialMux](https://www.ardu-badge.com/serialMux)\n  * `flrig` and **fldigi** work');
    expect(r.added).toContain('[serialMux](https://www.ardu-badge.com/serialMux)');
  });

  it('hostile lines are either plain text or rejected, never structure', () => {
    for (const line of ['[docs]: http://evil.example', '[^1]: hijacked', 'x <h2>mid</h2>', '[ ] task', 'see [^1]', '| a | b |\n|---|---|']) {
      expect(() => addDayLog(BASE, DAY, line)).not.toThrow();
    }
    expect(() => addDayLog(BASE, DAY, '[click](javascript:alert(1))')).toThrow(DayLogRejected);
    expect(() => addDayLog(BASE, DAY, 'see [docs] there')).toThrow(/linkReference/);
    expect(() => addDayLog(BASE, DAY, '![x](https://a.example/i.png)')).toThrow(/image/);
  });
});

describe('CLI', { timeout: 60_000 }, () => {
  it('a rejection is exit 2 with exactly one stderr line and no stdout', () => {
    const r = spawnSync(process.execPath, ['scripts/brain-daylog.ts'], {
      input: JSON.stringify({ body: BASE, text: '[click](javascript:alert(1))', date: DAY }),
      encoding: 'utf8',
    });
    expect(r.status).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr.trim().split('\n')).toHaveLength(1);
    expect(r.stderr).toMatch(/^brain:daylog: rejected: .*link URL/);
  });

  it('bad input is one stderr line too', () => {
    const r = spawnSync(process.execPath, ['scripts/brain-daylog.ts'], { input: 'nope', encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr.trim().split('\n')).toHaveLength(1);
  });
});
