/**
 * One-time import of the Hugo-era repo posts (src/content/posts/**) into Brain, so Brain becomes their source of
 * truth (decision en8vv5v8). This module is pure: it turns a post file into the Brain entry to create. The CLI
 * (scripts/brain-import-legacy.ts) writes a manifest; the entries and image attachments are then created through
 * the Brain API, and `linkAttachments` swaps the image placeholders for the new attachment ids.
 *
 * Erasable TypeScript only (runs under `node` type stripping and vitest).
 */
import { parse } from 'yaml';
import type { SiteMeta } from './brain-export.ts';

export const IMPORT_TAG = 'import:legacy-hugo-2026-12';
export const IMPORT_ID = 'legacy-hugo-2026-12';

export type LegacyPlan = {
  source: string;
  project: 'writing' | 'wiki';
  type: 'walkthrough';
  status: 'active';
  title: string;
  tags: string[];
  metadata: { source: string; import: string; site: SiteMeta & { path: string } };
  /** Post body with local images as `attachment:{{legacy:<file>}}` placeholders. */
  body: string;
  /** Local image files (in src/assets/legacy) the body references, in order of first use. */
  images: string[];
};

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function splitFrontMatter(text: string): { data: Record<string, unknown>; body: string } {
  const m = text.match(FRONT_MATTER);
  if (!m) throw new Error('no YAML front matter');
  const data = parse(m[1]) as unknown;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('front matter is not a mapping');
  return { data: data as Record<string, unknown>, body: text.slice(m[0].length) };
}

const KNOWN = new Set([
  'title',
  'date',
  'lastmod',
  'summary',
  'tags',
  'draft',
  'section',
  'projectTopics',
  'workshopTopics',
  'adventureTopics',
  'categories',
  'archived',
  'legacyPath',
]);
const LISTS = ['tags', 'projectTopics', 'workshopTopics', 'adventureTopics', 'categories'] as const;

/** `../../assets/legacy/<file>` image targets (any depth), with an optional title. */
const LOCAL_IMAGE = /(!\[[^\]]*\]\()(?:\.\.\/)+assets\/legacy\/([^)\s]+)((?:\s+"[^"\n]*")?\))/g;

const day = (v: unknown, key: string, source: string): string => {
  const s = v instanceof Date ? v.toISOString() : String(v);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!m) throw new Error(`${source}: ${key} is not a date`);
  return m[1];
};

const tagSlug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function planLegacyPost(source: string, text: string): LegacyPlan {
  const { data, body } = splitFrontMatter(text);
  for (const key of Object.keys(data)) if (!KNOWN.has(key)) throw new Error(`${source}: unsupported front matter key ${key}`);
  if (data.draft === true) throw new Error(`${source}: refusing to import a draft`);
  if (typeof data.title !== 'string' || !data.title) throw new Error(`${source}: missing title`);
  if (typeof data.summary !== 'string') throw new Error(`${source}: missing summary`);

  const path = source.replace(/^src\/content\/posts\//, '').replace(/\.mdx?$/, '');
  const section = (data.section as SiteMeta['section'] | undefined) ?? 'posts';
  const site: SiteMeta & { path: string } = { path, section, date: day(data.date, 'date', source) };
  if (data.lastmod !== undefined) site.lastmod = day(data.lastmod, 'lastmod', source);
  site.summary = data.summary;
  for (const key of LISTS) {
    const v = data[key];
    if (v === undefined || v === null) continue;
    if (!Array.isArray(v)) throw new Error(`${source}: ${key} is not a list`);
    const list = v.map(String);
    if (list.length) site[key] = list;
  }
  if (data.archived === true) site.archived = true;
  if (typeof data.legacyPath === 'string') site.legacyPath = data.legacyPath;

  const wiki = section === 'wiki';
  const topics = [...(site.projectTopics ?? []), ...(site.workshopTopics ?? []), ...(site.adventureTopics ?? [])];
  const topicTags = [
    ...(section !== 'posts' ? [section] : []),
    ...(topics.length ? topics : (site.tags ?? [])),
  ]
    .map(tagSlug)
    .filter(Boolean);

  const images: string[] = [];
  const outBody = body.replace(/^(?:[ \t]*\r?\n)+/, '').replace(LOCAL_IMAGE, (_all, open: string, file: string, close: string) => {
    if (!images.includes(file)) images.push(file);
    return `${open}attachment:{{legacy:${file}}}${close}`;
  });

  return {
    source,
    project: wiki ? 'wiki' : 'writing',
    type: 'walkthrough',
    status: 'active',
    title: data.title,
    tags: ['public', wiki ? 'site-wiki' : 'site-post', IMPORT_TAG, ...[...new Set(topicTags)].slice(0, 3)],
    metadata: { source, import: IMPORT_ID, site },
    body: outBody,
    images,
  };
}

const PLACEHOLDER = /attachment:\{\{legacy:([^}]+)\}\}/g;

/** Replaces `attachment:{{legacy:<file>}}` with `attachment:<id>`; every file must have an id. */
export function linkAttachments(body: string, ids: Map<string, string>): string {
  return body.replace(PLACEHOLDER, (_all, file: string) => {
    const id = ids.get(file);
    if (!id) throw new Error(`no attachment id for ${file}`);
    return `attachment:${id}`;
  });
}
