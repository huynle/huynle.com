/**
 * addDayLog(): append a dated entry to a page's `## Logs` section, in the format the legacy pages already use
 * (`### Ddd MM/DD/YYYY` under `## Logs`, newest at the bottom). Fixtures are the real bodies of four pages.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addDayLog, dayHeading, denverDay, fnv1a } from '../scripts/lib/daylog.ts';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures/daylog', `${name}.md`), 'utf8');
const DAY = '2026-12-11';

describe('dates', () => {
  it('formats headings like the legacy pages', () => {
    expect(dayHeading('2024-11-02')).toBe('Sat 11/02/2024');
    expect(dayHeading('2026-12-11')).toBe('Fri 12/11/2026');
  });

  it('defaults to the day in America/Denver, not UTC', () => {
    expect(denverDay(new Date('2026-12-12T05:00:00Z'))).toBe('2026-12-11'); // 22:00 MST
    expect(denverDay(new Date('2026-12-12T08:00:00Z'))).toBe('2026-12-12');
    expect(denverDay(new Date('2026-07-01T05:30:00Z'))).toBe('2026-06-30'); // 23:30 MDT
  });

  it('a Date argument is read in America/Denver', () => {
    const r = addDayLog('Intro.\n', new Date('2026-12-12T05:00:00Z'), 'late night');
    expect(r.body).toContain('### Fri 12/11/2026');
  });

  it('rejects an invalid date string', () => {
    expect(() => addDayLog('x\n', '2026-13-01', 'a')).toThrow(/date/);
    expect(() => addDayLog('x\n', '2026-02-30', 'a')).toThrow(/date/);
  });
});

describe('real pages', () => {
  it('t1agybfi (Yaesu): new day appended at the end, compact style, `-` bullets', () => {
    const body = fixture('t1agybfi');
    const r = addDayLog(body, DAY, 'replaced the BT401 with an HC-06\n  * works with flrig now');
    expect(r.body).toBe(body + '### Fri 12/11/2026\n- replaced the BT401 with an HC-06\n  * works with flrig now\n');
    expect(r.unchanged).toBe(false);
    expect(r.added).toBe('### Fri 12/11/2026\n- replaced the BT401 with an HC-06\n  * works with flrig now');
  });

  it('voron-0-1 (mixed styles): follows the latest day (blank line before, none after, `+` bullets)', () => {
    const body = fixture('voron-0-1');
    const r = addDayLog(body, DAY, 'replaced the hotend');
    expect(r.body.startsWith(body)).toBe(true);
    expect(r.body.slice(body.length)).toBe('\n### Fri 12/11/2026\n+ replaced the hotend\n');
  });

  it('lowrider: keeps the page bullet marker (+)', () => {
    const body = fixture('lowrider');
    const r = addDayLog(body, DAY, 'cut the first panel');
    expect(r.body.slice(body.length)).toBe('### Fri 12/11/2026\n+ cut the first panel\n');
  });

  it('3d-printers: `# Log` with `##` days (latest day has a blank line before it)', () => {
    const body = fixture('3d-printers');
    const r = addDayLog(body, DAY, 'new nozzle');
    expect(r.body.slice(body.length)).toBe('\n## Fri 12/11/2026\n+ new nozzle\n');
  });

  it('an existing day gets the bullets at the end of its block, before the next heading', () => {
    const body = fixture('t1agybfi');
    const r = addDayLog(body, '2024-11-03', 'one more idea');
    const before = '  * arduino library [serialMux](https://www.ardu-badge.com/serialMux)\n';
    expect(r.body).toBe(body.replace(before, before + '- one more idea\n'));
    expect(r.added).toBe('- one more idea');
  });

  it('a spaced page: existing day block keeps its trailing blank line', () => {
    const body = fixture('voron-0-1');
    const r = addDayLog(body, '2022-04-28', 'late note');
    expect(r.body).toBe(body.replace('- 06:34 print turned out very well\n', '- 06:34 print turned out very well\n- late note\n'));
  });

  it('an older date goes before the first newer day (chronological order)', () => {
    const body = fixture('t1agybfi');
    const r = addDayLog(body, '2024-11-10', 'in between');
    expect(r.body).toBe(body.replace('### Mon 11/25/2024\n', '### Sun 11/10/2024\n- in between\n### Mon 11/25/2024\n'));
  });

  it('is idempotent: the same text under the same day is a no-op', () => {
    const once = addDayLog(fixture('t1agybfi'), DAY, 'same thing').body;
    const twice = addDayLog(once, DAY, 'same thing');
    expect(twice.unchanged).toBe(true);
    expect(twice.body).toBe(once);
    expect(twice.added).toBe('');
  });
});

describe('structure', () => {
  it('no Logs section: appends `## Logs` at the end', () => {
    const r = addDayLog('# Title\n\nSome text.\n', DAY, 'first');
    expect(r.body).toBe('# Title\n\nSome text.\n\n## Logs\n\n### Fri 12/11/2026\n- first\n');
  });

  it('empty body', () => {
    expect(addDayLog('', DAY, 'first').body).toBe('## Logs\n\n### Fri 12/11/2026\n- first\n');
  });

  it('never touches text after the Logs section (a later section of the same level)', () => {
    const body = '## Logs\n\n### Sat 11/02/2024\n- a\n\n## Parts\n\n- bolt\n';
    expect(addDayLog(body, DAY, 'b').body).toBe('## Logs\n\n### Sat 11/02/2024\n- a\n\n### Fri 12/11/2026\n- b\n\n## Parts\n\n- bolt\n');
  });

  it('ignores headings inside code fences', () => {
    const body = '## Logs\n### Sat 11/02/2024\n- a\n```sh\n## not a heading\n```\n';
    expect(addDayLog(body, DAY, 'b').body).toBe(body + '### Fri 12/11/2026\n- b\n');
  });

  it('an empty Logs section gets the first day', () => {
    expect(addDayLog('# Logs\n', DAY, 'x').body).toBe('# Logs\n\n## Fri 12/11/2026\n- x\n');
  });

  it('keeps list markers, numbered items and indented lines; drops blank lines', () => {
    const r = addDayLog('## Logs\n', DAY, 'plain\n* star\n1. one\n   indented\n\n+ plus');
    expect(r.added).toBe('### Fri 12/11/2026\n- plain\n* star\n1. one\n   indented\n+ plus');
  });

  it('preserves CRLF line endings and a missing trailing newline', () => {
    const crlf = '## Logs\r\n### Sat 11/02/2024\r\n- a\r\n';
    expect(addDayLog(crlf, DAY, 'b').body).toBe('## Logs\r\n### Sat 11/02/2024\r\n- a\r\n### Fri 12/11/2026\r\n- b\r\n');
    expect(addDayLog('## Logs\n### Sat 11/02/2024\n- a', DAY, 'b').body).toBe('## Logs\n### Sat 11/02/2024\n- a\n### Fri 12/11/2026\n- b');
  });

  it('empty text is an error', () => {
    expect(() => addDayLog('x', DAY, ' \n ')).toThrow(/text/);
  });
});

describe('npm run brain:daylog (CLI)', () => {
  const run = (stdin: string) => spawnSync(process.execPath, ['scripts/brain-daylog.ts'], { input: stdin, encoding: 'utf8' });

  it('prints {body, diff, unchanged} and exits 0', () => {
    const r = run(JSON.stringify({ body: '## Logs\n### Sat 11/02/2024\n- a\n', text: 'b', date: DAY }));
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.body).toBe('## Logs\n### Sat 11/02/2024\n- a\n### Fri 12/11/2026\n- b\n');
    expect(out.unchanged).toBe(false);
    expect(out.diff).toContain('+### Fri 12/11/2026');
    expect(out.diff).toContain('+- b');
    expect(out.diff).toContain(' - a');
  });

  it('also reports the insertion (offset, insert) and a checksum of the input body, so a caller can apply it to a fresh copy', () => {
    for (const [name, date] of [['t1agybfi', DAY], ['t1agybfi', '2024-11-03'], ['voron-0-1', DAY], ['lowrider', '2024-01-01']] as const) {
      const body = fixture(name);
      const out = JSON.parse(run(JSON.stringify({ body, text: 'x\n- y', date })).stdout);
      expect(out.length).toBe(body.length);
      expect(out.fnv1a).toBe(fnv1a(body));
      expect(body.slice(0, out.offset) + out.insert + body.slice(out.offset)).toBe(out.body);
    }
    const crlf = '## Logs\r\n- a';
    const out = JSON.parse(run(JSON.stringify({ body: crlf, text: 'b', date: DAY })).stdout);
    expect(crlf.slice(0, out.offset) + out.insert + crlf.slice(out.offset)).toBe(out.body);
  });

  it('fnv1a is 32-bit FNV-1a over UTF-16 code units, 8 hex digits', () => {
    expect(fnv1a('')).toBe('811c9dc5');
    expect(fnv1a('a')).toBe('e40c292c');
    expect(fnv1a('é😀')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('exits 2 on bad input or more than 1 MiB', () => {
    expect(run('nope').status).toBe(2);
    expect(run(JSON.stringify({ body: 'x' })).status).toBe(2);
    expect(run(JSON.stringify({ body: 'x', text: 'y', date: '12/11/2026' })).status).toBe(2);
    const big = run(JSON.stringify({ body: 'x'.repeat(1024 * 1024), text: 'y' }));
    expect(big.status).toBe(2);
    expect(big.stderr).toContain('1 MiB');
  });
});
