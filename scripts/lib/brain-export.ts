/**
 * Brain → site export: turns public Brain entries into the generated site content:
 *
 * - `public,site-project` → `src/content/projects/*.md` (project cards)
 * - `public,site-now`     → `src/content/now.md`
 * - `public,site-post`    → `src/content/posts/<metadata.site.path>.md` (essays, project notes, travelogues)
 * - `public,site-wiki`    → `src/content/posts/wiki/<slug>.md` (evergreen wiki pages)
 * - `public,site-log` + `project:<card-slug>` → `src/content/logs/<date>-<slug>.md` (per-project progress log)
 * - referenced image attachments → `src/assets/brain/*`
 *
 * Fail closed: every exported entry is linted for private addresses, internal hostnames, emails and secret-looking
 * strings BEFORE anything is downloaded or written. Output is deterministic so an unchanged Brain yields no diff.
 *
 * Erasable TypeScript only (runs under `node` type stripping and vitest).
 */
import { mkdir, readdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { scanHtml, scanText } from './scan.mjs';

export type BrainEntry = {
  id: string;
  title: string;
  status: string;
  content: string;
  modified: string;
  tags: string[];
  project_id?: string;
  /** Creation time (ISO); posts and logs default their date to its UTC day. */
  created?: string;
  /** Free-form entry metadata; `metadata.site` carries post front matter (see SiteMeta). */
  metadata?: Record<string, unknown>;
};

export type SiteStatus = 'active' | 'paused' | 'shipped';
export type Link = { label: string; url: string };
export type Finding = { id: string; rule: string };

export type FetchOptions = {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  pageSize?: number;
  maxPages?: number;
};

export type ExportOptions = FetchOptions & { root: string };
export type ExportResult = {
  written: string[];
  deleted: string[];
  projects: number;
  now: boolean;
  posts: number;
  wiki: number;
  logs: number;
};

export const PROJECT_TAGS = ['public', 'site-project'];
export const NOW_TAGS = ['public', 'site-now'];
export const PROJECTS_DIR = 'src/content/projects';
export const NOW_FILE = 'src/content/now.md';
export const ASSETS_DIR = 'src/assets/brain';
export const POST_TAGS = ['public', 'site-post'];
export const WIKI_TAGS = ['public', 'site-wiki'];
export const LOG_TAGS = ['public', 'site-log'];
export const POSTS_DIR = 'src/content/posts';
export const POST_PROJECT = 'writing';
export const WIKI_PROJECT = 'wiki';
export const LOGS_DIR = 'src/content/logs';
/** Hand-written files inside POSTS_DIR the export never writes or deletes (the verify:dist draft fixture). */
export const KEEP_POSTS = new Set([`${POSTS_DIR}/draft-example.md`]);

/** Thrown when an exported entry trips a safety rule. Carries entry ids and rule names only, never the match. */
export class ExportLintError extends Error {
  findings: Finding[];
  constructor(findings: Finding[]) {
    super(
      `Brain export blocked by the safety lint (${findings.length} finding(s)); nothing was written.\n` +
        findings.map((f) => `  entry ${f.id}: ${f.rule}`).join('\n'),
    );
    this.name = 'ExportLintError';
    this.findings = findings;
  }
}

/** Thrown when a public entry's metadata or tags can't be exported safely. Nothing is written. */
export class ExportDataError extends Error {
  constructor(id: string, message: string) {
    super(`Brain export: entry ${id}: ${message}; nothing was written`);
    this.name = 'ExportDataError';
  }
}

// ─── Status ─────────────────────────────────────────────────────────────────

const STATUS_MAP: Record<string, SiteStatus> = {
  active: 'active',
  in_progress: 'active',
  completed: 'shipped',
  validated: 'shipped',
  blocked: 'paused',
  draft: 'paused',
  pending: 'paused',
};

/** Brain status → card status; `null` means "not exported" (archived, cancelled, superseded, unknown). */
export function mapStatus(status: string): SiteStatus | null {
  return STATUS_MAP[status] ?? null;
}

/** Posts, wiki pages and logs are published only from these statuses (draft/pending/blocked stay private). */
const PUBLISHED = new Set(['active', 'in_progress', 'completed', 'validated']);

export function isPublishedStatus(status: string): boolean {
  return PUBLISHED.has(status);
}

// ─── Titles and slugs ───────────────────────────────────────────────────────

const PROJECT_PREFIX = /^\s*project\s*:\s*/i;

export function displayTitle(title: string): string {
  return title.replace(PROJECT_PREFIX, '').trim();
}

export function slugify(title: string): string {
  const slug = displayTitle(title)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'untitled';
}

// ─── Body parsing ───────────────────────────────────────────────────────────

const HEADING = /^#{1,6}\s/;
const SECTION_END = /^#{1,2}\s/;
const LINKS_HEADING = /^##\s+links\s*$/i;
const LINK_ITEM = /^\s*[-*+]\s+\[([^\]]+)\]\(([^)\s]+)\)\s*$/;
const NOT_PARAGRAPH = /^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\||!\[|<)/;

function stripInline(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strips a leading `# H1` (Brain entries often repeat their title) and leading blank lines. */
function dropLeadingTitle(lines: string[]): string[] {
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (i < lines.length && /^#\s/.test(lines[i])) i++;
  return lines.slice(i);
}

const tidy = (lines: string[]) => lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** first paragraph → summary, `## Links` list → links (http(s) only), everything else → body. */
export function parseBody(content: string): { summary: string; links: Link[]; body: string } {
  const lines = dropLeadingTitle(content.replace(/\r\n?/g, '\n').split('\n'));
  const links: Link[] = [];
  const keep: string[] = [];

  // Pass 1: lift out the `## Links` section.
  for (let i = 0; i < lines.length; i++) {
    if (!LINKS_HEADING.test(lines[i])) {
      keep.push(lines[i]);
      continue;
    }
    let j = i + 1;
    for (; j < lines.length && !SECTION_END.test(lines[j]); j++) {
      const m = lines[j].match(LINK_ITEM);
      if (m && /^https?:\/\//i.test(m[2])) links.push({ label: m[1].trim(), url: m[2] });
    }
    i = j - 1;
  }

  // Pass 2: the first plain paragraph (outside code fences) becomes the summary.
  let start = -1;
  let end = -1;
  let inFence = false;
  for (let i = 0; i < keep.length; i++) {
    const line = keep[i];
    if (/^(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence || line.trim() === '' || NOT_PARAGRAPH.test(line) || HEADING.test(line)) continue;
    if (i > 0 && keep[i - 1].trim() !== '' && !HEADING.test(keep[i - 1])) continue; // mid-block
    start = i;
    end = i;
    while (end + 1 < keep.length && keep[end + 1].trim() !== '' && !HEADING.test(keep[end + 1])) end++;
    break;
  }
  const summary = start === -1 ? '' : stripInline(keep.slice(start, end + 1).join(' '));
  const body = start === -1 ? tidy(keep) : tidy([...keep.slice(0, start), ...keep.slice(end + 1)]);
  return { summary, links, body };
}

// ─── Safety lint ────────────────────────────────────────────────────────────

/** Rules beyond scripts/lib/scan.mjs (shared with verify:dist; tokens and secret assignments live there), specific to Brain content. */
const EXTRA_RULES: { rule: string; pattern: RegExp }[] = [
  {
    rule: 'cgnat-ipv4', // 100.64.0.0/10, the Tailscale range
    pattern: /(?<![\d.])100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}(?![\d]|\.\d)/g,
  },
  {
    rule: 'internal-host',
    // The lookbehind (incl. `.`) lets a match start only at the beginning of a hostname, which keeps this linear.
    pattern: /(?<![A-Za-z0-9.-])(?:[a-z0-9-]+\.)+(?:local|lan|internal|localdomain|home\.arpa|corp)(?![A-Za-z0-9-])/gi,
  },
];

const RULE_ORDER = [
  'private-ipv4',
  'cgnat-ipv4',
  'tailnet-host',
  'internal-host',
  'email',
  'token',
  'bearer-token',
  'private-key',
  'secret-assignment',
  'raw-html',
];

/** Markdown with fenced and inline code removed: code is escaped when rendered, so it can't inject markup. */
function stripCode(markdown: string): string {
  return markdown
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*$/gm, ' ')
    .replace(/(`+)[^`]*?\1/g, ' ');
}

const DANGEROUS_ELEMENT = /<\/?(?:script|style|iframe|object|embed)\b/i;
/** `javascript:` (or an entity-obfuscated scheme) where Markdown or HTML takes a URL. */
const JS_URL = [
  /(?:\]\(\s*<?|<|(?:href|src|action|formaction|xlink:href|data)\s*=\s*["']?)\s*javascript\s*:/i,
  /^\s*\[[^\]\n]+\]:\s*<?\s*javascript\s*:/im,
  /(?:\]\(\s*<?|(?:href|src)\s*=\s*["']?)[^)\s"'<>]*&(?:#|colon;|tab;|newline;)/i,
];

/**
 * Raw HTML the strict CSP site must never render: script/style/iframe/object/embed elements, `javascript:` URLs,
 * and `on*=` / `style=` attributes. Raw `<div>`, `<img>`, `<details>` etc. stay allowed.
 */
export function hasDangerousHtml(markdown: string): boolean {
  const text = stripCode(markdown);
  if (DANGEROUS_ELEMENT.test(text) || JS_URL.some((r) => r.test(text))) return true;
  return scanHtml(text).some((f) => f.rule === 'event-handler' || f.rule === 'style-attr');
}

/** Lints title + content. Returns one finding per (entry, rule); the matched text is deliberately dropped. */
export function lintEntry(entry: BrainEntry): Finding[] {
  const site = entry.metadata?.site;
  const text = [entry.title, entry.content, ...(site === undefined ? [] : stringValues(site))].join('\n');
  const rules = new Set<string>(scanText(text).map((f) => f.rule));
  for (const { rule, pattern } of EXTRA_RULES) {
    if (new RegExp(pattern.source, pattern.flags).test(text)) rules.add(rule);
  }
  if (hasDangerousHtml(entry.content)) rules.add('raw-html');
  return [...rules]
    .sort((a, b) => RULE_ORDER.indexOf(a) - RULE_ORDER.indexOf(b))
    .map((rule) => ({ id: entry.id, rule }));
}

/** Every string inside a metadata value (rendered front matter is linted like the body). */
function stringValues(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringValues);
  if (value && typeof value === 'object') return Object.values(value).flatMap(stringValues);
  return [];
}

// ─── Brain API (v2) ─────────────────────────────────────────────────────────

type BrainV2Summary = {
  id: string;
  project?: string;
  title: string;
  status: string;
  tags?: string[];
  updated_at?: string;
};

type BrainV2Entry = BrainV2Summary & {
  body?: string;
  content?: string;
  modified?: string;
  project_id?: string;
  created_at?: string;
  metadata?: Record<string, unknown> | null;
};

const apiBase = (baseUrl: string) => baseUrl.replace(/\/+$/, '') + '/api/v2';

async function brainGet(opts: FetchOptions, path: string, accept = 'application/json'): Promise<Response> {
  const res = await (opts.fetch ?? fetch)(apiBase(opts.baseUrl) + path, {
    headers: { authorization: `Bearer ${opts.token}`, accept },
  });
  if (!res.ok) throw new Error(`Brain API returned ${res.status} for ${path.split('?')[0]}`);
  return res;
}

function toBrainEntry(raw: BrainV2Entry): BrainEntry {
  return {
    id: raw.id,
    title: raw.title,
    status: raw.status,
    content: raw.body ?? raw.content ?? '',
    modified: raw.updated_at ?? raw.modified ?? '',
    tags: raw.tags ?? [],
    project_id: raw.project ?? raw.project_id,
    created: raw.created_at,
    metadata: raw.metadata ?? undefined,
  };
}

/** Fetches every entry carrying ALL `tags` via Brain v2 cursor pagination, then hydrates each entry's body. */
export async function fetchAllEntries(opts: FetchOptions, tags: string[]): Promise<BrainEntry[]> {
  const pageSize = opts.pageSize ?? 100;
  const maxPages = opts.maxPages ?? 50;
  const summaries: BrainV2Summary[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;

  for (let page = 0; page < maxPages; page++) {
    const qs = new URLSearchParams({
      tags: tags.join(','),
      limit: String(pageSize),
      sort: 'created_asc',
    });
    if (cursor) qs.set('cursor', cursor);
    const data = (await (await brainGet(opts, `/entries?${qs}`)).json()) as {
      items?: BrainV2Summary[];
      next_cursor?: string | null;
    };
    for (const item of data.items ?? []) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        summaries.push(item);
      }
    }
    cursor = data.next_cursor ?? null;
    if (!cursor) {
      const full: BrainEntry[] = [];
      for (const s of summaries) {
        const entry = toBrainEntry(
          (await (await brainGet(opts, `/entries/${encodeURIComponent(s.id)}`)).json()) as BrainV2Entry,
        );
        // Re-check what the server returned: an entry missing a queried tag (e.g. `public`) fails the export.
        const missing = tags.filter((t) => !entry.tags.includes(t));
        if (missing.length > 0) {
          throw new ExportDataError(entry.id || s.id, `returned for tags ${tags.join(',')} but lacks tag ${missing.join(',')}`);
        }
        full.push(entry);
      }
      return full;
    }
  }
  throw new Error(`Brain export: more than ${maxPages} pages for tags=${tags.join(',')}; refusing a partial export`);
}

// ─── Attachments ────────────────────────────────────────────────────────────

/**
 * `![alt](attachment:<id>)` or a Brain attachment content URL (`<origin>/api/v<n>/attachments/<id>/content`), with an
 * optional `"title"`. Groups: 1 alt, 2 id (attachment:), 3 origin, 4 API version, 5 id (URL), 6 query, 7 title.
 */
const IMAGE_REF =
  /!\[([^\]]*)\]\((?:attachment:([A-Za-z0-9_-]+)|(https?:\/\/[^)\s/]+)\/api\/v(\d+)\/attachments\/([A-Za-z0-9_-]+)\/content([^)\s]*))(\s+"[^"\n]*")?\)/g;
/** Any Brain attachment reference, image or not: each one must be a valid IMAGE_REF. */
const ANY_ATTACHMENT_REF = /\]\(\s*<?attachment:|\/api\/v\d+\/attachments\//g;

const IMAGE_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  // No SVG: it can carry script, and Astro serves it unoptimized.
};

type AttachmentRef = { id: string; entryIds: Set<string> };

/**
 * Image refs in an entry body. Content URLs must be `/api/v2/` on BRAIN_URL's origin; any other attachment
 * reference (another host, another API version, a non-image link) fails the export.
 */
function attachmentRefs(body: string, entry: BrainEntry, baseUrl: string): string[] {
  const origin = new URL(baseUrl).origin.toLowerCase();
  const ids: string[] = [];
  for (const m of body.matchAll(IMAGE_REF)) {
    if (m[3] !== undefined && (m[3].toLowerCase() !== origin || m[4] !== '2')) {
      throw new ExportDataError(entry.id, `attachment URL is not ${origin}/api/v2/`);
    }
    ids.push((m[2] ?? m[5]) as string);
  }
  const anyRefs = body.match(ANY_ATTACHMENT_REF)?.length ?? 0;
  if (anyRefs !== ids.length) throw new ExportDataError(entry.id, 'attachment reference that is not an image');
  return ids;
}

type AttachmentMeta = { id?: string; entry_id?: string | null; media_type?: string };

/** Checks ownership (every referencing entry must own it) and type before downloading anything. */
async function downloadImage(opts: FetchOptions, ref: AttachmentRef): Promise<{ file: string; bytes: Uint8Array }> {
  const path = `/attachments/${encodeURIComponent(ref.id)}`;
  const meta = (await (await brainGet(opts, path)).json()) as AttachmentMeta;
  for (const entryId of ref.entryIds) {
    if (!meta.entry_id || meta.entry_id !== entryId) {
      throw new ExportDataError(entryId, `attachment ${ref.id} belongs to ${meta.entry_id ? 'another entry' : 'no entry'}`);
    }
  }
  const declared = (meta.media_type ?? '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_EXT[declared]) {
    throw new Error(`Brain export: attachment ${ref.id} is not an allowed image (${declared || 'unknown type'})`);
  }
  const res = await brainGet(opts, `${path}/content`, 'image/*');
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = IMAGE_EXT[type];
  if (!ext || type !== declared) {
    throw new Error(`Brain export: attachment ${ref.id} is not an allowed image (${type || 'unknown type'})`);
  }
  return { file: `${ref.id}${ext}`, bytes: new Uint8Array(await res.arrayBuffer()) };
}

function rewriteImages(body: string, files: Map<string, string>, prefix: string): string {
  return body.replace(IMAGE_REF, (...m: (string | undefined)[]) => {
    const id = (m[2] ?? m[5]) as string;
    return `![${m[1]}](${prefix}${files.get(id)}${m[7] ?? ''})`;
  });
}

/** Body + metadata above this size fail the export (keeps lint and render cost bounded). */
export const MAX_ENTRY_BYTES = 256 * 1024;

function checkSize(entry: BrainEntry): void {
  const bytes =
    Buffer.byteLength(entry.title, 'utf8') +
    Buffer.byteLength(entry.content, 'utf8') +
    Buffer.byteLength(JSON.stringify(entry.metadata ?? {}), 'utf8');
  if (bytes > MAX_ENTRY_BYTES) {
    throw new ExportDataError(entry.id, `body + metadata size is ${bytes} bytes, over the ${MAX_ENTRY_BYTES / 1024} KiB limit`);
  }
}

/** Relative path from a generated markdown file to ASSETS_DIR, with a trailing slash. */
function assetPrefix(file: string): string {
  return posix.relative(posix.dirname(file), ASSETS_DIR) + '/';
}

// ─── Rendering ──────────────────────────────────────────────────────────────

const q = (s: string) => JSON.stringify(s); // JSON strings are valid YAML double-quoted scalars

function isoDay(modified: string, id: string): string {
  const d = new Date(modified);
  if (Number.isNaN(d.getTime())) throw new Error(`Brain export: entry ${id} has an invalid modified date`);
  return d.toISOString().slice(0, 10);
}

const withBody = (frontmatter: string[], body: string) =>
  `---\n${frontmatter.join('\n')}\n---\n` + (body ? `\n${body}\n` : '');

function renderProject(entry: BrainEntry, status: SiteStatus, parsed: ReturnType<typeof parseBody>, body: string) {
  const links = parsed.links.length
    ? ['links:', ...parsed.links.flatMap((l) => [`  - label: ${q(l.label)}`, `    url: ${q(l.url)}`])]
    : ['links: []'];
  return withBody(
    [
      `title: ${q(displayTitle(entry.title))}`,
      `status: ${status}`,
      `summary: ${q(parsed.summary)}`,
      ...links,
      `updated: ${isoDay(entry.modified, entry.id)}`,
      `brainId: ${q(entry.id)}`,
    ],
    body,
  );
}

const nowBody = (entry: BrainEntry) => tidy(dropLeadingTitle(entry.content.replace(/\r\n?/g, '\n').split('\n')));

// ─── Posts, wiki pages and logs ─────────────────────────────────────────────

export const SECTIONS = ['posts', 'projs', 'traveling', 'wiki'] as const;
export type Section = (typeof SECTIONS)[number];

/**
 * `metadata.site` on a `site-post` / `site-wiki` entry: the post's front matter. Every field is optional.
 *
 * - `path`: the collection id and URL (`/posts/<path>/`), lowercase `a-z0-9_-` segments joined by `/`. Default:
 *   `<slug-of-title>` for section `posts`, else `<section>/<slug-of-title>`. Wiki paths must start with `wiki/`.
 * - `section`: `posts` (default) | `projs` | `traveling` | `wiki` (forced for `site-wiki`).
 * - `date` / `lastmod`: `YYYY-MM-DD`. `date` defaults to the entry's creation day.
 * - `summary`: defaults to the body's first paragraph.
 * - `tags`, `projectTopics`, `workshopTopics`, `adventureTopics`, `categories`: string lists.
 * - `archived`: boolean. `legacyPath`: the old Hugo URL (`/…`), kept for reference (nginx owns the redirects).
 *
 * `site-log` entries read only `date` and `summary`.
 */
export type SiteMeta = {
  path?: string;
  section?: Section;
  date?: string;
  lastmod?: string;
  summary?: string;
  tags?: string[];
  projectTopics?: string[];
  workshopTopics?: string[];
  adventureTopics?: string[];
  categories?: string[];
  archived?: boolean;
  legacyPath?: string;
};

const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const SAFE_PATH = /^[a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*$/;
const LEGACY_PATH = /^\/[^\s"]*$/;
const LIST_KEYS = ['tags', 'projectTopics', 'workshopTopics', 'adventureTopics', 'categories'] as const;

/** Reads and validates `metadata.site`; anything malformed fails the whole export. */
export function readSiteMeta(entry: BrainEntry): SiteMeta {
  const site = entry.metadata?.site;
  if (site === undefined || site === null) return {};
  const fail = (msg: string) => new ExportDataError(entry.id, `metadata.site.${msg}`);
  if (typeof site !== 'object' || Array.isArray(site)) throw new ExportDataError(entry.id, 'metadata.site must be an object');
  const raw = site as Record<string, unknown>;
  const out: SiteMeta = {};
  const str = (key: keyof SiteMeta, pattern?: RegExp) => {
    const v = raw[key];
    if (v === undefined || v === null) return undefined;
    if (typeof v !== 'string' || (pattern && !pattern.test(v))) throw fail(`${key} is invalid`);
    return v;
  };
  out.path = str('path', SAFE_PATH);
  const section = str('section');
  if (section !== undefined && !(SECTIONS as readonly string[]).includes(section)) throw fail('section is invalid');
  out.section = section as Section | undefined;
  out.date = str('date', DAY);
  out.lastmod = str('lastmod', DAY);
  out.summary = str('summary');
  out.legacyPath = str('legacyPath', LEGACY_PATH);
  for (const key of LIST_KEYS) {
    const v = raw[key];
    if (v === undefined || v === null) continue;
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw fail(`${key} must be a list of strings`);
    out[key] = v as string[];
  }
  if (raw.archived !== undefined && raw.archived !== null) {
    if (typeof raw.archived !== 'boolean') throw fail('archived must be true or false');
    out.archived = raw.archived;
  }
  return out;
}

/** Body as written in Brain: line endings normalized, leading blank lines and trailing whitespace dropped. */
const verbatim = (content: string) =>
  content
    .replace(/\r\n?/g, '\n')
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd();

const creationDay = (entry: BrainEntry) => isoDay(entry.created || entry.modified, entry.id);

type PostPlan = { entry: BrainEntry; kind: 'post' | 'wiki'; file: string; explicit: boolean; front: string[]; body: string };

function planPost(entry: BrainEntry, kind: 'post' | 'wiki'): PostPlan {
  const meta = readSiteMeta(entry);
  let section: Section = meta.section ?? 'posts';
  if (kind === 'wiki') {
    if (meta.section && meta.section !== 'wiki') throw new ExportDataError(entry.id, 'a site-wiki page must be in section wiki');
    section = 'wiki';
  }
  const path = meta.path ?? (section === 'posts' ? slugify(entry.title) : `${section}/${slugify(entry.title)}`);
  if (kind === 'wiki' && !path.startsWith('wiki/')) throw new ExportDataError(entry.id, 'a site-wiki path must start with wiki/');
  const file = `${POSTS_DIR}/${path}.md`;
  if (KEEP_POSTS.has(file)) throw new ExportDataError(entry.id, `path ${path} is reserved`);

  const body = verbatim(entry.content);
  const list = (key: (typeof LIST_KEYS)[number]) => {
    const v = meta[key] ?? [];
    return v.length ? [`${key}: ${JSON.stringify(v)}`] : [];
  };
  const front = [
    `title: ${q(entry.title)}`,
    `date: ${meta.date ?? creationDay(entry)}`,
    ...(meta.lastmod ? [`lastmod: ${meta.lastmod}`] : []),
    `summary: ${q(meta.summary ?? parseBody(body).summary)}`,
    ...(section !== 'posts' ? [`section: ${section}`] : []),
    ...list('tags'),
    ...list('projectTopics'),
    ...list('workshopTopics'),
    ...list('adventureTopics'),
    ...list('categories'),
    ...(meta.archived ? ['archived: true'] : []),
    ...(meta.legacyPath ? [`legacyPath: ${q(meta.legacyPath)}`] : []),
    `brainId: ${q(entry.id)}`,
  ];
  return { entry, kind, file, explicit: meta.path !== undefined, front, body };
}

/** Explicit paths must be unique (they are URLs); a defaulted path that collides gets a stable `-<id>` suffix. */
function assignPostFiles(plans: PostPlan[]): PostPlan[] {
  const owner = new Map<string, string>();
  for (const p of plans.filter((x) => x.explicit)) {
    const prev = owner.get(p.file);
    if (prev) throw new ExportDataError(p.entry.id, `path ${p.file.slice(POSTS_DIR.length + 1, -3)} is also used by entry ${prev}`);
    owner.set(p.file, p.entry.id);
  }
  for (const p of plans.filter((x) => !x.explicit)) {
    if (owner.has(p.file)) {
      p.file = `${p.file.slice(0, -3)}-${slugify(p.entry.id)}.md`;
      const prev = owner.get(p.file);
      if (prev) {
        throw new ExportDataError(p.entry.id, `suffixed path ${p.file.slice(POSTS_DIR.length + 1, -3)} is also used by entry ${prev}`);
      }
    }
    owner.set(p.file, p.entry.id);
  }
  return plans;
}

type LogPlan = { entry: BrainEntry; file: string; front: string[]; body: string };

const PROJECT_TAG = /^project:(.+)$/;

function planLogs(entries: BrainEntry[], cardSlugs: Set<string>): LogPlan[] {
  const taken = new Set<string>();
  return entries.map((entry) => {
    const projects = entry.tags.map((t) => t.match(PROJECT_TAG)?.[1]).filter((t): t is string => !!t);
    if (projects.length !== 1) {
      throw new ExportDataError(entry.id, `a site-log needs exactly one project:<slug> tag (found ${projects.length})`);
    }
    const project = projects[0];
    if (!cardSlugs.has(project)) {
      throw new ExportDataError(entry.id, `project:${project} has no public site-project card`);
    }
    const meta = readSiteMeta(entry);
    const date = meta.date ?? creationDay(entry);
    let name = `${date}-${slugify(entry.title)}`;
    if (taken.has(name)) name = `${name}-${slugify(entry.id)}`;
    taken.add(name);
    const body = tidy(dropLeadingTitle(entry.content.replace(/\r\n?/g, '\n').split('\n')));
    const front = [
      `title: ${q(displayTitle(entry.title))}`,
      `date: ${date}`,
      `project: ${q(project)}`,
      `summary: ${q(meta.summary ?? parseBody(body).summary)}`,
      `brainId: ${q(entry.id)}`,
    ];
    return { entry, file: `${LOGS_DIR}/${name}.md`, front, body };
  });
}

// ─── Orchestration ──────────────────────────────────────────────────────────

const byId = (a: BrainEntry, b: BrainEntry) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function uniqueById(entries: BrainEntry[]): BrainEntry[] {
  const seen = new Map<string, BrainEntry>();
  for (const e of entries) if (!seen.has(e.id)) seen.set(e.id, e);
  return [...seen.values()].sort(byId);
}

async function listFiles(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter((d) => d.isFile()).map((d) => d.name);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

/** Every file below `dir`, as paths relative to `root` (posix separators). */
async function listTree(root: string, dir: string): Promise<string[]> {
  let dirents;
  try {
    dirents = await readdir(join(root, dir), { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
  const out: string[] = [];
  for (const d of dirents) {
    const rel = `${dir}/${d.name}`;
    if (d.isDirectory()) out.push(...(await listTree(root, rel)));
    else if (d.isFile()) out.push(rel);
  }
  return out;
}

/** Removes empty directories below (not including) `dir`. */
async function pruneEmptyDirs(abs: string): Promise<void> {
  let dirents;
  try {
    dirents = await readdir(abs, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw err;
  }
  for (const d of dirents) {
    if (!d.isDirectory()) continue;
    const sub = join(abs, d.name);
    await pruneEmptyDirs(sub);
    if ((await readdir(sub)).length === 0) await rmdir(sub);
  }
}

async function sameContent(path: string, next: string | Uint8Array): Promise<boolean> {
  try {
    const cur = await readFile(path);
    return Buffer.compare(cur, typeof next === 'string' ? Buffer.from(next, 'utf8') : Buffer.from(next)) === 0;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}

const published = (entries: BrainEntry[]) => uniqueById(entries).filter((e) => isPublishedStatus(e.status));

/**
 * Fetch → lint (fail closed) → validate metadata, paths and log projects (fail closed) → download referenced
 * images → render → write changed files, delete stale ones.
 */
export async function runExport(opts: ExportOptions): Promise<ExportResult> {
  const projectEntries = uniqueById(await fetchAllEntries(opts, PROJECT_TAGS)).filter(
    (e) => mapStatus(e.status) !== null,
  );
  const nowEntry =
    uniqueById(await fetchAllEntries(opts, NOW_TAGS))
      .filter((e) => mapStatus(e.status) !== null)
      .sort((a, b) => Date.parse(b.modified) - Date.parse(a.modified) || byId(a, b))[0] ?? null;
  const postEntries = published(await fetchAllEntries(opts, POST_TAGS));
  const wikiEntries = published(await fetchAllEntries(opts, WIKI_TAGS)).filter(
    (e) => !postEntries.some((p) => p.id === e.id),
  );
  const logEntries = published(await fetchAllEntries(opts, LOG_TAGS));

  // Posts come only from Brain project `writing`, wiki pages only from `wiki`; logs from any project.
  for (const e of postEntries) if (e.project_id !== POST_PROJECT) {
    throw new ExportDataError(e.id, `site-post entries must be in Brain project ${POST_PROJECT} (found ${e.project_id ?? 'none'})`);
  }
  for (const e of wikiEntries) if (e.project_id !== WIKI_PROJECT) {
    throw new ExportDataError(e.id, `site-wiki entries must be in Brain project ${WIKI_PROJECT} (found ${e.project_id ?? 'none'})`);
  }

  const exported = [...projectEntries, ...(nowEntry ? [nowEntry] : []), ...postEntries, ...wikiEntries, ...logEntries];
  exported.forEach(checkSize);
  const findings = exported.flatMap(lintEntry);
  if (findings.length > 0) throw new ExportLintError(findings);

  // Slugs: in id order, first claim wins; later collisions get a stable `-<id>` suffix.
  const taken = new Set<string>();
  const cards = projectEntries.map((entry) => {
    let slug = slugify(entry.title);
    if (taken.has(slug)) slug = `${slug}-${slugify(entry.id)}`;
    taken.add(slug);
    return { entry, slug, parsed: parseBody(entry.content) };
  });
  const nowText = nowEntry ? nowBody(nowEntry) : '';
  const posts = assignPostFiles([
    ...postEntries.map((e) => planPost(e, 'post')),
    ...wikiEntries.map((e) => planPost(e, 'wiki')),
  ]);
  const logs = planLogs(logEntries, new Set(cards.map((c) => c.slug)));

  const refs = new Map<string, AttachmentRef>();
  const collect = (body: string, entry: BrainEntry) => {
    for (const id of attachmentRefs(body, entry, opts.baseUrl)) {
      const ref = refs.get(id) ?? { id, entryIds: new Set<string>() };
      ref.entryIds.add(entry.id);
      refs.set(id, ref);
    }
  };
  for (const c of cards) collect(c.parsed.body, c.entry);
  if (nowEntry) collect(nowText, nowEntry);
  for (const p of [...posts, ...logs]) collect(p.body, p.entry);
  const images = new Map<string, { file: string; bytes: Uint8Array }>();
  for (const id of [...refs.keys()].sort()) images.set(id, await downloadImage(opts, refs.get(id)!));
  const imageFiles = new Map([...images].map(([id, img]) => [id, img.file]));

  const planned = new Map<string, string | Uint8Array>();
  for (const { entry, slug, parsed } of cards) {
    const body = rewriteImages(parsed.body, imageFiles, '../../assets/brain/');
    planned.set(`${PROJECTS_DIR}/${slug}.md`, renderProject(entry, mapStatus(entry.status)!, parsed, body));
  }
  if (nowEntry) {
    const body = rewriteImages(nowText, imageFiles, '../assets/brain/');
    planned.set(NOW_FILE, withBody([`updated: ${isoDay(nowEntry.modified, nowEntry.id)}`], body));
  }
  for (const p of [...posts, ...logs]) {
    planned.set(p.file, withBody(p.front, rewriteImages(p.body, imageFiles, assetPrefix(p.file))));
  }
  for (const img of images.values()) planned.set(`${ASSETS_DIR}/${img.file}`, img.bytes);

  const stale = [
    ...(await listFiles(join(opts.root, PROJECTS_DIR))).filter((f) => f.endsWith('.md')).map((f) => `${PROJECTS_DIR}/${f}`),
    ...(await listFiles(join(opts.root, ASSETS_DIR))).map((f) => `${ASSETS_DIR}/${f}`),
    ...(await listTree(opts.root, POSTS_DIR)).filter((f) => /\.mdx?$/.test(f) && !KEEP_POSTS.has(f)),
    ...(await listFiles(join(opts.root, LOGS_DIR))).filter((f) => f.endsWith('.md')).map((f) => `${LOGS_DIR}/${f}`),
  ]
    .filter((p) => !planned.has(p))
    .sort();

  const written: string[] = [];
  for (const rel of [...planned.keys()].sort()) {
    const abs = join(opts.root, rel);
    if (await sameContent(abs, planned.get(rel)!)) continue;
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, planned.get(rel)!);
    written.push(rel);
  }
  for (const rel of stale) await rm(join(opts.root, rel));
  await pruneEmptyDirs(join(opts.root, POSTS_DIR));

  return {
    written,
    deleted: stale,
    projects: cards.length,
    now: nowEntry !== null,
    posts: posts.filter((p) => p.kind === 'post').length,
    wiki: posts.filter((p) => p.kind === 'wiki').length,
    logs: logs.length,
  };
}
