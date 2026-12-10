import { describe, expect, it } from 'vitest';
import { NAV } from '../src/consts';
import { isNavCurrent } from '../src/lib/content';

describe('NAV', () => {
  it('lists the plain header links in order, with Log between Now and About', () => {
    expect(NAV.map((n) => [n.label, n.href])).toEqual([
      ['Wiki', '/wiki/'],
      ['Archive', '/archive/'],
      ['Posts', '/posts/'],
      ['Now', '/now/'],
      ['Log', '/log/'],
      ['About', '/about/'],
    ]);
  });
});

describe('isNavCurrent', () => {
  it('marks a section on its index and on pages below it', () => {
    expect(isNavCurrent('/log/', '/log/')).toBe(true);
    expect(isNavCurrent('/log/2026-12-09-first-light/', '/log/')).toBe(true);
    expect(isNavCurrent('/posts/wiki/git-workflow/', '/posts/')).toBe(true);
  });

  it('does not match a different section that shares a prefix, or home', () => {
    expect(isNavCurrent('/logbook/', '/log/')).toBe(false);
    expect(isNavCurrent('/projects/brain/', '/log/')).toBe(false);
    expect(isNavCurrent('/log/x/', '/')).toBe(false);
    expect(isNavCurrent('/', '/')).toBe(true);
  });
});
