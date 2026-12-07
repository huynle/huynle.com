import { describe, expect, it } from 'vitest';
import {
  byDateDesc,
  byLastModDesc,
  byProjectOrder,
  computeTagCloud,
  formatDate,
  groupByYear,
  groupTaxonomy,
  isoDate,
  isPublished,
  readingTime,
  slugifyTopic,
} from '../src/lib/content';

describe('isPublished', () => {
  it('keeps drafts out of production builds', () => {
    expect(isPublished({ data: { draft: true } }, true)).toBe(false);
    expect(isPublished({ data: { draft: false } }, true)).toBe(true);
  });

  it('shows drafts in development', () => {
    expect(isPublished({ data: { draft: true } }, false)).toBe(true);
  });
});

describe('byDateDesc', () => {
  it('sorts newest first', () => {
    const items = [
      { id: 'a', data: { date: new Date('2026-01-01') } },
      { id: 'c', data: { date: new Date('2026-03-01') } },
      { id: 'b', data: { date: new Date('2026-02-01') } },
    ];
    expect([...items].sort(byDateDesc).map((i) => i.id)).toEqual(['c', 'b', 'a']);
  });

  it('breaks ties by id so output is deterministic', () => {
    const d = new Date('2026-01-01');
    const items = [
      { id: 'b', data: { date: d } },
      { id: 'a', data: { date: d } },
    ];
    expect([...items].sort(byDateDesc).map((i) => i.id)).toEqual(['a', 'b']);
  });
});

describe('byLastModDesc', () => {
  it('prefers lastmod over date and falls back to date', () => {
    const items = [
      { id: 'old-edited-recently', data: { date: new Date('2020-01-01'), lastmod: new Date('2025-01-01') } },
      { id: 'newer-unedited', data: { date: new Date('2024-06-01') } },
      { id: 'oldest', data: { date: new Date('2019-01-01') } },
    ];
    expect([...items].sort(byLastModDesc).map((i) => i.id)).toEqual([
      'old-edited-recently',
      'newer-unedited',
      'oldest',
    ]);
  });
});

describe('formatDate', () => {
  it('formats in UTC so builds do not depend on the machine time zone', () => {
    expect(formatDate(new Date('2026-10-20T00:00:00Z'))).toBe('20 Oct 2026');
    expect(formatDate(new Date('2026-01-05T23:30:00Z'))).toBe('05 Jan 2026');
  });
});

describe('isoDate', () => {
  it('returns YYYY-MM-DD in UTC', () => {
    expect(isoDate(new Date('2026-10-20T23:59:00Z'))).toBe('2026-10-20');
  });
});

describe('readingTime', () => {
  it('is at least one minute', () => {
    expect(readingTime('')).toBe(1);
    expect(readingTime('a few words')).toBe(1);
  });

  it('uses about 220 words per minute and ignores code fences and markup', () => {
    const words = Array.from({ length: 660 }, () => 'word').join(' ');
    const code = '```sh\n' + Array.from({ length: 500 }, () => 'x').join(' ') + '\n```';
    expect(readingTime(`# Title\n\n${words}\n\n${code}`)).toBe(3);
  });
});

describe('byProjectOrder', () => {
  it('lists active, then paused, then shipped; newest update first within a status', () => {
    const p = (id: string, status: 'active' | 'paused' | 'shipped', updated: string) => ({
      id,
      data: { status, updated: new Date(updated) },
    });
    const items = [
      p('shipped-new', 'shipped', '2026-10-01'),
      p('paused', 'paused', '2026-01-01'),
      p('active-old', 'active', '2026-01-01'),
      p('active-new', 'active', '2026-09-01'),
    ];
    expect([...items].sort(byProjectOrder).map((i) => i.id)).toEqual([
      'active-new',
      'active-old',
      'paused',
      'shipped-new',
    ]);
  });
});

describe('slugifyTopic', () => {
  it('normalizes spaces, underscores, and punctuation to lowercase kebab slugs', () => {
    expect(slugifyTopic('3D Printers')).toBe('3d-printers');
    expect(slugifyTopic('K40 Laser')).toBe('k40-laser');
    expect(slugifyTopic('ham_radio')).toBe('ham-radio');
    expect(slugifyTopic('power supply')).toBe('power-supply');
  });
});

describe('groupTaxonomy', () => {
  it('groups by normalized slug, deduplicates within an entry, and sorts alphabetically', () => {
    const entries = [
      { id: '1', topics: ['Homelab', 'homelab', 'Ham Radio'] },
      { id: '2', topics: ['homelab', '3D Printers'] },
    ];
    const groups = groupTaxonomy(entries, (e) => e.topics);
    expect(groups.map((g) => [g.slug, g.count])).toEqual([
      ['3d-printers', 1],
      ['ham-radio', 1],
      ['homelab', 2],
    ]);
  });
});

describe('computeTagCloud', () => {
  it('scales higher-count tags larger than lower-count tags logarithmically', () => {
    const cloud = computeTagCloud([
      { name: 'rare', slug: 'rare', count: 1 },
      { name: 'common', slug: 'common', count: 5 },
    ]);
    expect(cloud[0].sizeRem).toBeLessThan(cloud[1].sizeRem);
    expect(cloud[0].sizeRem).toBeGreaterThanOrEqual(0.84);
    expect(cloud[1].sizeRem).toBeLessThanOrEqual(1.32);
  });
});

describe('groupByYear', () => {
  it('groups entries by UTC year descending', () => {
    const entries = [
      { id: 'a', data: { date: new Date('2024-12-01T00:00:00Z') } },
      { id: 'b', data: { date: new Date('2024-01-15T00:00:00Z') } },
      { id: 'c', data: { date: new Date('2022-05-01T00:00:00Z') } },
    ];
    const grouped = groupByYear(entries);
    expect(grouped.map((g) => [g.year, g.items.length])).toEqual([
      [2024, 2],
      [2022, 1],
    ]);
  });
});
