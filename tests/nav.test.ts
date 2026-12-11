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
    expect(isNavCurrent('/posts/projs/homelab/', '/posts/')).toBe(true);
  });

  it('does not match a different section that shares a prefix, or home', () => {
    expect(isNavCurrent('/logbook/', '/log/')).toBe(false);
    expect(isNavCurrent('/projects/brain/', '/log/')).toBe(false);
    expect(isNavCurrent('/log/x/', '/')).toBe(false);
    expect(isNavCurrent('/', '/')).toBe(true);
  });
});

describe('isNavCurrent: wiki pages live under /posts/wiki/', () => {
  it('marks Wiki, not Posts, on a wiki page', () => {
    expect(isNavCurrent('/posts/wiki/t1agybfi/', '/wiki/')).toBe(true);
    expect(isNavCurrent('/posts/wiki/t1agybfi/', '/posts/')).toBe(false);
  });
  it('keeps Posts on other posts and the posts index', () => {
    expect(isNavCurrent('/posts/', '/posts/')).toBe(true);
    expect(isNavCurrent('/posts/hello-new-site/', '/posts/')).toBe(true);
    expect(isNavCurrent('/posts/wikipedia-notes/', '/posts/')).toBe(true);
    expect(isNavCurrent('/posts/wikipedia-notes/', '/wiki/')).toBe(false);
  });
});
