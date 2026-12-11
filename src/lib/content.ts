/** Small, framework-free helpers shared by pages. Kept pure so they can be unit tested. */

import { dropMarkdownImages, dropTags, replaceFencedCode, unwrapMarkdownLinks } from './inline-markdown';

/** Drafts are visible in `astro dev` but never in a production build. */
export function isPublished(entry: { data: { draft: boolean } }, prod: boolean): boolean {
  return !(prod && entry.data.draft);
}

/**
 * Header active state: `href` is current on itself and on every page below it (`/log/` on `/log/<id>/`).
 * Home (`/`) is current only on `/`. Hrefs end in `/`, so `/log/` never matches `/logbook/`.
 * Wiki pages are served under `/posts/wiki/`, so they mark Wiki rather than Posts.
 */
export function isNavCurrent(path: string, href: string): boolean {
  const section = path.startsWith('/posts/wiki/') ? '/wiki' + path.slice('/posts/wiki'.length) : path;
  return section === href || (href !== '/' && section.startsWith(href));
}

/** Newest first; ties broken by id so output is deterministic. */
export function byDateDesc(
  a: { id: string; data: { date: Date } },
  b: { id: string; data: { date: Date } },
): number {
  const diff = b.data.date.getTime() - a.data.date.getTime();
  return diff !== 0 ? diff : a.id.localeCompare(b.id);
}

/** Most recently edited first (`lastmod ?? date`); ties broken by `date` desc, then `id`. */
export function byLastModDesc(
  a: { id: string; data: { date: Date; lastmod?: Date } },
  b: { id: string; data: { date: Date; lastmod?: Date } },
): number {
  const aTime = (a.data.lastmod ?? a.data.date).getTime();
  const bTime = (b.data.lastmod ?? b.data.date).getTime();
  return bTime - aTime || b.data.date.getTime() - a.data.date.getTime() || a.id.localeCompare(b.id);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "20 Oct 2026", always in UTC so builds don't depend on the machine's time zone. */
export function formatDate(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${day} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** "2026-10-20" in UTC, for `<time datetime>`. */
export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const WORDS_PER_MINUTE = 220;

/** Estimated minutes to read a markdown body (code fences excluded), minimum 1. */
export function readingTime(markdown: string): number {
  const prose = markdown.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`[\]()!-]/g, ' ');
  const words = prose.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/** Plain-text excerpt of a markdown body for static search indexing (code blocks & markup stripped). */
export function extractSearchText(markdown: string, maxLen = 600): string {
  // Linear scanners with the same results as the old regexes (which were quadratic on unclosed brackets).
  const cleaned = dropTags(unwrapMarkdownLinks(dropMarkdownImages(replaceFencedCode(markdown, ' '), ' ')), ' ')
    .replace(/[#>*_`~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  const cut = cleaned.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.7 ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * Find older (`prev`) and newer (`next`) neighbours for a post within its section.
 * Expects `posts` sorted newest-first (`byDateDesc`). Falls back to the full list
 * if the post is the only entry in its section.
 */
export function getAdjacentPosts<T extends { id: string; data: { section: string } }>(
  posts: T[],
  currentId: string,
): { prev: T | null; next: T | null } {
  const current = posts.find((p) => p.id === currentId);
  if (!current) return { prev: null, next: null };

  const inSection = posts.filter((p) => p.data.section === current.data.section);
  const pool = inSection.length > 1 ? inSection : posts;
  const idx = pool.findIndex((p) => p.id === currentId);
  if (idx === -1) return { prev: null, next: null };

  return {
    next: idx > 0 ? pool[idx - 1] : null,
    prev: idx < pool.length - 1 ? pool[idx + 1] : null,
  };
}

export type ProjectStatus = 'active' | 'paused' | 'shipped';
const STATUS_RANK: Record<ProjectStatus, number> = { active: 0, paused: 1, shipped: 2 };

/** Active work first, then paused, then shipped; newest update first within a status; id breaks ties. */
export function byProjectOrder(
  a: { id: string; data: { status: ProjectStatus; updated: Date } },
  b: { id: string; data: { status: ProjectStatus; updated: Date } },
): number {
  return (
    STATUS_RANK[a.data.status] - STATUS_RANK[b.data.status] ||
    b.data.updated.getTime() - a.data.updated.getTime() ||
    a.id.localeCompare(b.id)
  );
}

/** Normalize a topic or tag name into a clean lowercase URL slug. */
export function slugifyTopic(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

export interface TaxonomyGroup<T> {
  name: string;
  slug: string;
  count: number;
  items: T[];
}

/** Group entries by a multi-valued taxonomy extractor; sorted alphabetically by display name. */
export function groupTaxonomy<T>(entries: T[], extract: (item: T) => string[]): TaxonomyGroup<T>[] {
  const bySlug = new Map<string, TaxonomyGroup<T>>();
  for (const entry of entries) {
    const seen = new Set<string>();
    for (const raw of extract(entry)) {
      const name = raw.trim();
      const slug = slugifyTopic(name);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const existing = bySlug.get(slug);
      if (existing) {
        existing.items.push(entry);
        existing.count++;
      } else {
        bySlug.set(slug, { name, slug, count: 1, items: [entry] });
      }
    }
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export interface TagCloudItem {
  name: string;
  slug: string;
  count: number;
  sizeRem: number;
}

/** Logarithmic tag-cloud sizing matching the old Hugo hizzle tagcloud, sorted alphabetically. */
export function computeTagCloud(
  groups: Pick<TaxonomyGroup<unknown>, 'name' | 'slug' | 'count'>[],
  minRem = 0.84,
  maxRem = 1.32,
): TagCloudItem[] {
  if (groups.length === 0) return [];
  const counts = groups.map((g) => g.count);
  const min = Math.min(...counts);
  const max = Math.max(...counts) + 1;
  const logMin = Math.log(min);
  const logSpan = Math.log(max) - logMin;

  return groups.map((g) => {
    const weight = logSpan > 0 ? (Math.log(g.count) - logMin) / logSpan : 0;
    const sizeRem = Number((minRem + (maxRem - minRem) * weight).toFixed(3));
    return { name: g.name, slug: g.slug, count: g.count, sizeRem };
  });
}

export interface YearGroup<T> {
  year: number;
  items: T[];
}

/** Group entries by UTC year descending (assumes entries are already sorted within each year). */
export function groupByYear<T extends { data: { date: Date } }>(entries: T[]): YearGroup<T>[] {
  const map = new Map<number, T[]>();
  for (const entry of entries) {
    const year = entry.data.date.getUTCFullYear();
    const list = map.get(year);
    if (list) list.push(entry);
    else map.set(year, [entry]);
  }
  return [...map.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, items]) => ({ year, items }));
}
