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
import { htmlToHast, markdownToMdast } from 'satteri';
import { scanText } from './scan.mjs';
import { dropMarkdownImages, unwrapMarkdownLinks } from '../../src/lib/inline-markdown.ts';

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

export type ExportOptions = FetchOptions & {
  root: string;
  /** "Today" for the future-date check on logs (default: the current time). */
  now?: Date;
};
export type ExportResult = {
  written: string[];
  deleted: string[];
  projects: number;
  now: boolean;
  posts: number;
  wiki: number;
  logs: number;
  /** Logs skipped because their card is retired (not exported); reported, not fatal. */
  warnings: string[];
};

export const PROJECT_TAGS = ['public', 'site-project'];
/** Every card entry, public or not and any status: only their slug and Brain project are read (retired cards). */
export const ANY_CARD_TAGS = ['site-project'];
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
  /** The problem alone, without the entry id and the "nothing was written" suffix (used by brain:lint). */
  detail: string;
  constructor(id: string, message: string) {
    super(`Brain export: entry ${id}: ${message}; nothing was written`);
    this.name = 'ExportDataError';
    this.detail = message;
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

/** Plain-text summary from Markdown: images dropped, links unwrapped, emphasis markers and backticks removed. */
export function stripInline(text: string): string {
  return unwrapMarkdownLinks(dropMarkdownImages(text, ''))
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
  'parse-limit',
];

// ─── Parser input limits ────────────────────────────────────────────────────

/**
 * Sätteri (the Markdown parser behind the exporter checks and the site) is quadratic in the number of `_`/`*`
 * delimiter runs (64k `brn_` ≈ 3.5 s) and memory-quadratic in HTML entities (32k `&lt;` throws
 * ERR_STRING_TOO_LONG, which would fail every hourly sync). These cheap linear counts run before any parsing.
 * The legacy corpus peaks at 110 delimiter runs, 1 entity and a 3-character run.
 */
export const MAX_ENTITIES = 2000;
export const MAX_DELIMITER_RUNS = 5000;
export const MAX_DELIMITER_RUN_LENGTH = 1000;
const ENTITY = /&(?:#[0-9]{1,8}|#[xX][0-9A-Fa-f]{1,8}|[A-Za-z][A-Za-z0-9]{0,31});/g;

/** The first limit `text` exceeds, as a human-readable reason, or null. Linear. */
export function parseLimitProblem(text: string): string | null {
  let entities = 0;
  for (const _ of text.matchAll(ENTITY)) {
    if (++entities > MAX_ENTITIES) {
      return `more than ${MAX_ENTITIES.toLocaleString('en-US')} HTML entities (like &amp;lt;); write the characters directly or use a code block`;
    }
  }
  let runs = 0;
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    if (c !== '_' && c !== '*') {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < text.length && text[j] === c) j++;
    if (j - i > MAX_DELIMITER_RUN_LENGTH) {
      return `a run of ${j - i} '${c}' characters (limit ${MAX_DELIMITER_RUN_LENGTH.toLocaleString('en-US')})`;
    }
    if (++runs > MAX_DELIMITER_RUNS) {
      return `more than ${MAX_DELIMITER_RUNS.toLocaleString('en-US')} '_'/'*' delimiter runs; put long identifiers in code blocks`;
    }
    i = j;
  }
  return null;
}

// ─── Markdown structure (Sätteri mdast: the same parser the site renders with) ──

export type MdNode = {
  type: string;
  value?: string;
  url?: string;
  identifier?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: MdNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
};

/** GFM is on for the site (Sätteri's default); positions are UTF-16 offsets into the source. */
export const parseMarkdown = (markdown: string): MdNode => markdownToMdast(markdown, { features: { gfm: true } }) as MdNode;

function walk(node: MdNode, visit: (n: MdNode) => void): void {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}

/** The URL scheme as a browser sees it (ASCII whitespace/controls ignored, entities already decoded), or null. */
function urlScheme(url: string): string | null {
  const cleaned = url.replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
  return cleaned.match(/^([a-z][a-z0-9+.-]*):/)?.[1] ?? null;
}

const SAFE_SCHEMES = new Set(['http', 'https', 'mailto']);
/** Elements a body may never contain, even though the site's renderer would drop them (early, fast signal). */
const DENIED_ELEMENTS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'meta', 'base', 'form', 'link', 'svg', 'math',
  'frame', 'frameset', 'applet', 'template', 'noscript', 'portal',
]);
const HTML_URL_PROPS = new Set(['href', 'src', 'action', 'formAction', 'data', 'poster', 'cite', 'background', 'longDesc', 'ping', 'xLinkHref', 'srcSet']);

/** True when a raw HTML fragment holds a denied element, an on*= / style= attribute, or a non-http(s)/mailto URL. */
function unsafeHtml(html: string): boolean {
  let bad = false;
  walk(htmlToHast(html, { fragment: true }) as MdNode, (n) => {
    if (bad || n.type !== 'element') return;
    if (DENIED_ELEMENTS.has(String(n.tagName).toLowerCase())) bad = true;
    for (const [key, value] of Object.entries(n.properties ?? {})) {
      if (/^on/i.test(key) || key === 'style') bad = true;
      if (HTML_URL_PROPS.has(key)) {
        for (const url of Array.isArray(value) ? value : [value]) {
          const scheme = urlScheme(String(url));
          if (scheme !== null && !SAFE_SCHEMES.has(scheme)) bad = true;
        }
      }
    }
  });
  return bad;
}

/**
 * Unsafe markup in a Markdown body, judged on the parsed tree (no regex code-stripping): raw `html` nodes are parsed
 * as HTML and checked, and every link/definition/image URL (entity-decoded by the parser) must be relative, http(s)
 * or mailto; images and definitions may also use `attachment:`. Code spans and blocks are code, never markup.
 * This is the exporter's early signal; the site's renderer sanitizes with an allowlist regardless.
 */
export function hasDangerousHtml(markdown: string): boolean {
  let bad = false;
  walk(parseMarkdown(markdown), (n) => {
    if (bad) return;
    if (n.type === 'html' && n.value && unsafeHtml(n.value)) bad = true;
    if ((n.type === 'link' || n.type === 'image' || n.type === 'definition') && n.url !== undefined) {
      const scheme = urlScheme(n.url);
      const ok = scheme === null || SAFE_SCHEMES.has(scheme) || (scheme === 'attachment' && n.type !== 'link');
      if (!ok) bad = true;
    }
  });
  return bad;
}

/** Lints title, content, tags and metadata.site. Returns one finding per (entry, rule); the matched text is deliberately dropped. */
export function lintEntry(entry: BrainEntry): Finding[] {
  // Never hand the parser input it can't handle in reasonable time and memory (runExport rejects it earlier).
  if (parseLimitProblem(entry.content) !== null) return [{ id: entry.id, rule: 'parse-limit' }];
  const site = entry.metadata?.site;
  const text = [entry.title, entry.content, ...entry.tags, ...(site === undefined ? [] : stringValues(site))].join('\n');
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

// ─── Content dates (revision history) ───────────────────────────────────────

type RevisionSummary = { revision: number; created_at: string };
type RevisionSnapshot = { title?: string; body?: string; content?: string; status?: string };

/** At most this many revisions are inspected per entry; a longer metadata-only streak fails closed. */
export const MAX_REVISIONS_WALKED = 200;
/** At most this many revision-list pages are read per entry (a server that keeps paging fails closed). */
export const MAX_REVISION_PAGES = 20;

/**
 * The day an entry's CONTENT last changed: the newest revision whose (title, body, status) differs from the
 * revision before it; revision 1 (or the oldest listed) counts as a change. Metadata-only revisions (slug pins,
 * notes) and project moves don't count. Walks newest→oldest, paging the list and fetching snapshots only as needed,
 * so an entry whose latest revision changed content costs 1 list + 2 snapshot requests. API errors fail closed.
 */
export async function contentDay(opts: FetchOptions, entryId: string): Promise<string> {
  const base = `/entries/${encodeURIComponent(entryId)}/revisions`;
  const revs: RevisionSummary[] = [];
  let cursor: string | null | undefined;
  let done = false;
  let pages = 0;
  const ensure = async (i: number) => {
    while (revs.length <= i && !done) {
      if (++pages > MAX_REVISION_PAGES) {
        throw new Error(`Brain export: entry ${entryId}: revision list has more than ${MAX_REVISION_PAGES} pages`);
      }
      const qs = new URLSearchParams({ limit: '200' });
      if (cursor) qs.set('cursor', cursor);
      const page = (await (await brainGet(opts, `${base}?${qs}`)).json()) as { items?: RevisionSummary[]; next_cursor?: string | null };
      const items = page.items ?? [];
      cursor = page.next_cursor;
      done = !cursor;
      if (items.length === 0 && !done) throw new Error(`Brain export: entry ${entryId}: revision list returned an empty page with a cursor`);
      revs.push(...items);
    }
    return i < revs.length;
  };
  const snapshots = new Map<number, string>();
  const key = async (rev: number) => {
    if (!snapshots.has(rev)) {
      const r = (await (await brainGet(opts, `${base}/${rev}`)).json()) as { snapshot?: RevisionSnapshot };
      const snap = r.snapshot ?? {};
      snapshots.set(rev, JSON.stringify([snap.title ?? '', snap.body ?? snap.content ?? '', snap.status ?? '']));
    }
    return snapshots.get(rev)!;
  };
  if (!(await ensure(0))) throw new Error(`Brain export: entry ${entryId} has no revisions`);
  for (let i = 0; ; i++) {
    if (i >= MAX_REVISIONS_WALKED) {
      throw new Error(`Brain export: entry ${entryId}: no content change in its newest ${MAX_REVISIONS_WALKED} revisions`);
    }
    const rev = revs[i];
    if (rev.revision <= 1 || !(await ensure(i + 1)) || (await key(rev.revision)) !== (await key(revs[i + 1].revision))) {
      return isoDay(rev.created_at, entryId);
    }
  }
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

/** Lists the summaries (no body, no metadata) of every entry carrying ALL `tags`, via cursor pagination. */
export async function listSummaries(opts: FetchOptions, tags: string[]): Promise<BrainV2Summary[]> {
  const pageSize = opts.pageSize ?? 100;
  const maxPages = opts.maxPages ?? 50;
  const summaries: BrainV2Summary[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const qs = new URLSearchParams({ tags: tags.join(','), limit: String(pageSize), sort: 'created_asc' });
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
    if (!cursor) return summaries;
  }
  throw new Error(`Brain export: more than ${maxPages} pages for tags=${tags.join(',')}; refusing a partial export`);
}

/** Re-check what the server returned: an entry missing a queried tag (e.g. `public`) fails the export. */
function checkTags(id: string, has: string[] | undefined, tags: string[]): void {
  const missing = tags.filter((t) => !(has ?? []).includes(t));
  if (missing.length > 0) throw new ExportDataError(id, `returned for tags ${tags.join(',')} but lacks tag ${missing.join(',')}`);
}

async function getEntry(opts: FetchOptions, id: string): Promise<BrainEntry> {
  return toBrainEntry((await (await brainGet(opts, `/entries/${encodeURIComponent(id)}`)).json()) as BrainV2Entry);
}

/** Fetches every entry carrying ALL `tags` via Brain v2 cursor pagination, then hydrates each entry's body. */
export async function fetchAllEntries(opts: FetchOptions, tags: string[]): Promise<BrainEntry[]> {
  const full: BrainEntry[] = [];
  for (const s of await listSummaries(opts, tags)) {
    const entry = await getEntry(opts, s.id);
    checkTags(entry.id || s.id, entry.tags, tags);
    full.push(entry);
  }
  return full;
}

// ─── Attachments ────────────────────────────────────────────────────────────

/** A Brain attachment content URL path, as accepted on BRAIN_URL's origin. */
const ATTACHMENT_PATH = /^\/api\/v2\/attachments\/([A-Za-z0-9_-]+)\/content$/;
const ATTACHMENT_ID = /^[A-Za-z0-9_-]+$/;
const LOOKS_LIKE_ATTACHMENT = /^\s*attachment:|\/api\/v\d+\/attachments\//i;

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
 * The attachment id a URL points at, or null for an ordinary URL. `attachment:<id>` and
 * `<BRAIN_URL origin>/api/v2/attachments/<id>/content` are accepted; any other attachment-looking URL (other host,
 * other API version, odd id) fails the export.
 */
function attachmentId(url: string, entry: BrainEntry, origin: string): string | null {
  if (!LOOKS_LIKE_ATTACHMENT.test(url)) return null;
  if (url.startsWith('attachment:')) {
    const id = url.slice('attachment:'.length);
    if (ATTACHMENT_ID.test(id)) return id;
  } else if (URL.canParse(url)) {
    const u = new URL(url);
    const m = u.pathname.match(ATTACHMENT_PATH);
    if (u.origin.toLowerCase() === origin && m) return m[1];
  }
  throw new ExportDataError(entry.id, `attachment URL is not attachment:<id> or ${origin}/api/v2/attachments/<id>/content`);
}

type AttachmentUse = { node: MdNode; id: string };

/**
 * Attachment uses in a body, from the parsed tree: inline images and the definitions that reference-style images
 * (`![a][r]` + `[r]: attachment:<id>`) resolve to. An attachment behind a link, a link reference, or raw HTML fails.
 */
function attachmentUses(body: string, entry: BrainEntry, baseUrl: string): AttachmentUse[] {
  const origin = new URL(baseUrl).origin.toLowerCase();
  const tree = parseMarkdown(body);
  const definitions = new Map<string, MdNode>();
  const imageRefs = new Set<string>();
  const linkRefs = new Set<string>();
  const uses: AttachmentUse[] = [];
  walk(tree, (n) => {
    if (n.type === 'definition' && n.identifier && !definitions.has(n.identifier)) definitions.set(n.identifier, n);
    if (n.type === 'imageReference' && n.identifier) imageRefs.add(n.identifier);
    if (n.type === 'linkReference' && n.identifier) linkRefs.add(n.identifier);
    if (n.type === 'image' && n.url !== undefined) {
      const id = attachmentId(n.url, entry, origin);
      if (id) uses.push({ node: n, id });
    }
    if (n.type === 'link' && n.url !== undefined && attachmentId(n.url, entry, origin)) {
      throw new ExportDataError(entry.id, 'attachment reference that is not an image (a link)');
    }
    if (n.type === 'html' && n.value && LOOKS_LIKE_ATTACHMENT.test(n.value.replace(/^[\s\S]*?(?=attachment:|\/api\/)/, ''))) {
      throw new ExportDataError(entry.id, 'attachment reference that is not an image (raw HTML)');
    }
  });
  for (const [identifier, def] of definitions) {
    const id = def.url === undefined ? null : attachmentId(def.url, entry, origin);
    if (!id) continue;
    if (linkRefs.has(identifier) || !imageRefs.has(identifier)) {
      throw new ExportDataError(entry.id, `attachment definition [${identifier}] is not used only by images`);
    }
    uses.push({ node: def, id });
  }
  return uses;
}

function attachmentRefs(body: string, entry: BrainEntry, baseUrl: string): string[] {
  return attachmentUses(body, entry, baseUrl).map((u) => u.id);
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

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Points every attachment image (inline or via a definition) at its downloaded file. Only the destination is
 * replaced, located from the node's source range (never alt text or title); then the result is parsed again and
 * must hold no attachment URL at all, so nothing unrewritten can reach the site.
 */
function rewriteImages(body: string, files: Map<string, string>, prefix: string, entry: BrainEntry, baseUrl: string): string {
  const edits: { start: number; end: number; text: string }[] = [];
  for (const { node, id } of attachmentUses(body, entry, baseUrl)) {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    const file = files.get(id);
    if (start === undefined || end === undefined || !file) {
      throw new ExportDataError(entry.id, `cannot place attachment ${id}`);
    }
    // The destination follows `(`, `<` or whitespace and ends at `>`, whitespace or `)`; alt text and titles don't.
    const m = body.slice(start, end).match(new RegExp(`(?<=[(<\\s])${escapeRegExp(String(node.url))}(?=[>\\s)]|$)`));
    if (!m || m.index === undefined) throw new ExportDataError(entry.id, `cannot rewrite attachment ${id} (unusual syntax)`);
    edits.push({ start: start + m.index, end: start + m.index + m[0].length, text: `${prefix}${file}` });
  }
  let out = body;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (attachmentUses(out, entry, baseUrl).length > 0) throw new ExportDataError(entry.id, 'an attachment URL survived rewriting');
  return out;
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

function renderProject(entry: BrainEntry, status: SiteStatus, parsed: ReturnType<typeof parseBody>, body: string, updated: string) {
  const links = parsed.links.length
    ? ['links:', ...parsed.links.flatMap((l) => [`  - label: ${q(l.label)}`, `    url: ${q(l.url)}`])]
    : ['links: []'];
  return withBody(
    [
      `title: ${q(displayTitle(entry.title))}`,
      `status: ${status}`,
      `summary: ${q(parsed.summary)}`,
      ...links,
      `updated: ${updated}`,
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
  /** Cards only: pinned slug (file name + /projects/<slug>/ URL), so renaming the card keeps its URL. */
  slug?: string;
};

/** A card slug: lowercase a-z0-9 words joined by single hyphens. */
const CARD_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Longest slug (card slug, log slug, each post path segment), pinned or derived from a title. */
export const MAX_SLUG_LENGTH = 100;

/** Fails when a slug (or post path segment) is too long; `what` says where it came from. */
function checkSlugLength(entry: BrainEntry, slug: string, what: string): string {
  for (const part of slug.split('/')) {
    if (part.length > MAX_SLUG_LENGTH) {
      throw new ExportDataError(entry.id, `${what} is ${part.length} characters, longer than ${MAX_SLUG_LENGTH}; shorten it`);
    }
  }
  return slug;
}
const RESERVED_CARD_SLUGS = new Set(['index']);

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
  out.slug = str('slug', CARD_SLUG);
  if (out.slug !== undefined && out.slug.length > MAX_SLUG_LENGTH) {
    throw fail(`slug is ${out.slug.length} characters, longer than ${MAX_SLUG_LENGTH}`);
  }
  if (out.slug !== undefined && RESERVED_CARD_SLUGS.has(out.slug)) throw fail('slug is reserved');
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
  const path = checkSlugLength(
    entry,
    meta.path ?? (section === 'posts' ? slugify(entry.title) : `${section}/${slugify(entry.title)}`),
    meta.path ? 'a metadata.site.path segment' : 'the slug from the title (pin metadata.site.path or shorten the title)',
  );
  if (kind === 'wiki' && !path.startsWith('wiki/')) throw new ExportDataError(entry.id, 'a site-wiki path must start with wiki/');
  if (kind === 'post' && (section === 'wiki' || path.startsWith('wiki/'))) {
    throw new ExportDataError(entry.id, 'only Brain project wiki (site-wiki) entries may use section wiki or a wiki/ path');
  }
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

/**
 * Collision-free names. Pass 1: reserved names (explicit post paths) must be unique. Pass 2: natural names (from
 * titles), in id order, first claim wins. Pass 3: the losers get `<name>-<id>`, which must not equal ANY other name,
 * natural or suffixed, whatever the id order; otherwise the export fails (nothing is ever overwritten).
 */
function assignNames<T extends { entry: BrainEntry }>(
  items: T[],
  name: (t: T) => string,
  reserved: (t: T) => boolean,
  what: string,
): Map<T, string> {
  const owner = new Map<string, string>();
  const out = new Map<T, string>();
  for (const t of items.filter(reserved)) {
    const prev = owner.get(name(t));
    if (prev) throw new ExportDataError(t.entry.id, `${what} ${name(t)} is also used by entry ${prev}`);
    owner.set(name(t), t.entry.id);
    out.set(t, name(t));
  }
  const losers: T[] = [];
  for (const t of items.filter((x) => !reserved(x))) {
    if (owner.has(name(t))) losers.push(t);
    else {
      owner.set(name(t), t.entry.id);
      out.set(t, name(t));
    }
  }
  for (const t of losers) {
    const suffixed = `${name(t)}-${slugify(t.entry.id)}`;
    const prev = owner.get(suffixed);
    if (prev) throw new ExportDataError(t.entry.id, `suffixed ${what} ${suffixed} is also used by entry ${prev}`);
    owner.set(suffixed, t.entry.id);
    out.set(t, suffixed);
  }
  return out;
}

/** Explicit paths must be unique (they are URLs); a defaulted path that collides gets a `-<id>` suffix. */
function assignPostFiles(plans: PostPlan[]): PostPlan[] {
  const stem = (p: PostPlan) => p.file.slice(POSTS_DIR.length + 1, -3);
  const names = assignNames(plans, stem, (p) => p.explicit, 'path');
  for (const p of plans) p.file = `${POSTS_DIR}/${names.get(p)}.md`;
  return plans;
}

type LogPlan = { entry: BrainEntry; file: string; front: string[]; body: string; card: string; date: string };

/** Any tag that looks like a card reference, whatever its case; validated in projectTags(). */
const PROJECT_TAG_ANY_CASE = /^project:/i;

/** The `project:<slug>` slugs of a log. Wrong case, an empty slug or a malformed slug fail closed. */
function projectTags(entry: BrainEntry): string[] {
  return entry.tags.filter((t) => PROJECT_TAG_ANY_CASE.test(t)).map((t) => {
    if (!t.startsWith('project:')) {
      throw new ExportDataError(entry.id, 'a project: tag must be lowercase (project:<slug>)');
    }
    const slug = t.slice('project:'.length);
    if (slug === '') throw new ExportDataError(entry.id, 'tag project: has an empty slug');
    if (!CARD_SLUG.test(slug)) {
      throw new ExportDataError(entry.id, 'a project: tag has an invalid slug: it must be lowercase a-z0-9 words joined by hyphens');
    }
    return slug;
  });
}

/**
 * Where a log points before any card is looked up: its single `project:<slug>` tag, else its Brain project.
 * Two or more tags, or neither a tag nor a Brain project, fail.
 */
function logTarget(entry: BrainEntry): { slug: string } | { home: string } {
  const tagged = projectTags(entry);
  if (tagged.length > 1) {
    throw new ExportDataError(entry.id, `a site-log may have at most one project:<slug> tag (found ${tagged.length})`);
  }
  if (tagged.length === 1) return { slug: tagged[0] };
  if (!entry.project_id) throw new ExportDataError(entry.id, 'a site-log with no Brain project needs a project:<slug> tag');
  return { home: entry.project_id };
}

/**
 * A log's date: `metadata.site.date` or its creation day (UTC). A date after `now`'s UTC day fails closed: it would
 * date the update (and its card's `updated:`) in the future.
 */
function logDate(entry: BrainEntry, meta: SiteMeta, now: Date): string {
  const date = meta.date ?? creationDay(entry);
  const today = now.toISOString().slice(0, 10);
  if (date > today) throw new ExportDataError(entry.id, `log date ${date} is in the future (today is ${today} UTC); fix metadata.site.date`);
  return date;
}

/** A log's file stem before same-day collisions: `<date>-<slug-of-title>`. */
const logName = (entry: BrainEntry, date: string) => `${date}-${checkSlugLength(entry, slugify(entry.title), 'the slug from the title')}`;

/** What a log can point at: a card's slug and Brain project. */
type CardRef = { slug: string; project?: string };

/**
 * Resolves each log to a card slug (decision b28rv1pe):
 * - `project:<slug>` tag (at most one; it wins): the exported card with that slug; a slug that only a retired card
 *   has → skip with a warning; a slug no card has → fail (typo).
 * - no tag: the single exported card in the log's own Brain project; two or more → fail; none, but a retired card
 *   lives there → skip with a warning; no card at all → fail.
 * "Retired" = a site-project entry titled `Project: …` that is not exported (archived/cancelled/superseded, or no
 * `public` tag). Entries without a Brain project never match by project.
 */
function planLogs(entries: BrainEntry[], cards: CardRef[], retired: CardRef[], now: Date): { plans: LogPlan[]; warnings: string[] } {
  const warnings: string[] = [];
  const skip = (entry: BrainEntry, why: string) => {
    warnings.push(`log ${entry.id} skipped: ${why}`);
    return null;
  };
  const plans = entries.flatMap((entry) => {
    const target = logTarget(entry);
    let project: string | null;
    if ('slug' in target) {
      const slug = target.slug;
      if (cards.some((c) => c.slug === slug)) project = slug;
      else if (retired.some((c) => c.slug === slug)) project = skip(entry, `its card ${slug} is retired (not public or archived)`);
      else throw new ExportDataError(entry.id, `project:${slug} has no site-project card`);
    } else {
      const home = target.home;
      const live = cards.filter((c) => c.project !== undefined && c.project === home);
      if (live.length === 1) project = live[0].slug;
      else if (live.length > 1) {
        throw new ExportDataError(
          entry.id,
          `Brain project ${home} has ${live.length} public site-project cards (${live.map((c) => c.slug).join(', ')}); tag the log project:<slug>`,
        );
      } else if (retired.some((c) => c.project !== undefined && c.project === home)) {
        project = skip(entry, `the card of Brain project ${home} is retired (not public or archived)`);
      } else {
        throw new ExportDataError(entry.id, `Brain project ${home} has no site-project card; add one or tag the log project:<slug>`);
      }
    }
    if (project === null) return [];
    const meta = readSiteMeta(entry);
    const date = logDate(entry, meta, now);
    const name = logName(entry, date);
    const body = tidy(dropLeadingTitle(entry.content.replace(/\r\n?/g, '\n').split('\n')));
    const front = [
      `title: ${q(displayTitle(entry.title))}`,
      `date: ${date}`,
      `project: ${q(project)}`,
      `summary: ${q(meta.summary ?? parseBody(body).summary)}`,
      `brainId: ${q(entry.id)}`,
    ];
    return [{ entry, name, file: '', front, body, card: project, date }];
  });
  const names = assignNames(plans, (p) => p.name, () => false, 'log name');
  return {
    plans: plans.map(({ name: _n, ...p }) => ({ ...p, file: `${LOGS_DIR}/${names.get(plans.find((x) => x.entry === p.entry)!)}.md` })),
    warnings,
  };
}

/** A card's slug as far as logs are concerned: its pinned slug if valid, else from its title (never throws). */
function looseCardSlug(entry: BrainEntry): string {
  const site = entry.metadata?.site as Record<string, unknown> | undefined;
  const pinned = site && typeof site === 'object' ? site.slug : undefined;
  return typeof pinned === 'string' && CARD_SLUG.test(pinned) ? pinned : slugify(entry.title);
}

/** Posts come only from Brain project `writing`, wiki pages only from `wiki`. */
function checkPostProject(entry: BrainEntry, kind: 'post' | 'wiki'): void {
  const want = kind === 'post' ? POST_PROJECT : WIKI_PROJECT;
  if (entry.project_id !== want) {
    throw new ExportDataError(entry.id, `site-${kind} entries must be in Brain project ${want} (found ${entry.project_id ?? 'none'})`);
  }
}

/** A card's slug before collisions: its validated pin, else from its title (length-checked). */
function cardSlug(entry: BrainEntry): { slug: string; pinned?: string } {
  const pinned = readSiteMeta(entry).slug;
  if (pinned !== undefined) return { slug: pinned, pinned };
  return { slug: checkSlugLength(entry, slugify(entry.title), 'the slug from the title (pin metadata.site.slug or shorten the title)') };
}

// ─── Pre-flight lint of one candidate (npm run brain:lint) ──────────────────

export const CANDIDATE_KINDS = ['log', 'post', 'wiki', 'card', 'now'] as const;
/** One entry as an agent is about to save it: no id, no status, no network needed. */
export type Candidate = {
  kind: (typeof CANDIDATE_KINDS)[number];
  title: string;
  body: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  /** The Brain project it will be saved in. */
  project?: string;
};
/** `rule` is a lint rule name or a check name; the matched text is never included. */
export type CandidateFinding = { rule: string; message: string };

/**
 * Runs the export's per-entry checks on one candidate, in the export's order: size, parser limits, safety lint,
 * metadata.site, then the checks for its kind (log card tags and Brain project, card title and slug, post/wiki
 * project and path). Checks that need other entries (card lookup, slug/path collisions, attachments) need Brain and
 * are left to the export. `url` is the page it would get, before any `-<id>` collision suffix, and only when there is no finding.
 */
export function lintCandidate(c: Candidate, now: Date = new Date()): { findings: CandidateFinding[]; url?: string } {
  const entry: BrainEntry = {
    id: 'candidate',
    title: c.title,
    status: 'active',
    content: c.body,
    modified: now.toISOString(),
    created: now.toISOString(),
    tags: c.tags ?? [],
    project_id: c.project,
    metadata: c.metadata,
  };
  const findings: CandidateFinding[] = [];
  const check = <T>(rule: string, fn: () => T): T | undefined => {
    try {
      return fn();
    } catch (err) {
      if (!(err instanceof ExportDataError)) throw err;
      findings.push({ rule, message: err.detail });
      return undefined;
    }
  };

  check('size', () => checkSize(entry));
  if (findings.length) return { findings };
  const problem = parseLimitProblem(entry.content);
  if (problem) return { findings: [{ rule: 'parse-limit', message: `body has ${problem}` }] };
  for (const f of lintEntry(entry)) findings.push({ rule: f.rule, message: `safety lint: ${f.rule} (fix the text; the match is not shown)` });
  const meta = check('metadata', () => readSiteMeta(entry));
  if (!meta) return { findings };

  let url: string | undefined;
  switch (c.kind) {
    case 'log': {
      check(entry.tags.some((t) => PROJECT_TAG_ANY_CASE.test(t)) ? 'project-tag' : 'brain-project', () => logTarget(entry));
      const date = check('metadata', () => logDate(entry, meta, now));
      const name = date && check('slug', () => logName(entry, date));
      if (name) url = `/log/${name}/`;
      break;
    }
    case 'card': {
      if (!PROJECT_PREFIX.test(entry.title)) {
        findings.push({ rule: 'card-title', message: 'a project card is titled "Project: <Name>"' });
      }
      const slug = check('slug', () => cardSlug(entry).slug);
      if (slug) url = `/projects/${slug}/`;
      break;
    }
    case 'post':
    case 'wiki': {
      check('brain-project', () => checkPostProject(entry, c.kind as 'post' | 'wiki'));
      const plan = check('path', () => planPost(entry, c.kind as 'post' | 'wiki'));
      if (plan) url = `/${plan.file.slice('src/content/'.length, -'.md'.length)}/`;
      break;
    }
    case 'now':
      url = '/now/';
      break;
  }
  // Never echo a URL built from text that tripped any check (it would repeat a secret or host, slugified).
  return url === undefined || findings.length > 0 ? { findings } : { findings, url };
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
  const exportedCardIds = new Set(projectEntries.map((e) => e.id));
  // Retired cards: site-project entries that are not exported and titled `Project: …`. Only what a log needs is kept:
  // the list summary (id, title, status, tags, project) decides; a `Project:` entry is fetched once for its pinned
  // metadata.site.slug and reduced to {slug, project} right away. Stray notes are never fetched; nothing of a
  // retired card is linted, dated or published.
  const retiredCards: CardRef[] = [];
  for (const summary of await listSummaries(opts, ANY_CARD_TAGS)) {
    checkTags(summary.id, summary.tags, ANY_CARD_TAGS);
    if (exportedCardIds.has(summary.id) || !PROJECT_PREFIX.test(summary.title)) continue;
    retiredCards.push({ slug: looseCardSlug(await getEntry(opts, summary.id)), project: summary.project });
  }

  // Posts come only from Brain project `writing`, wiki pages only from `wiki`; logs from any project.
  for (const e of postEntries) checkPostProject(e, 'post');
  for (const e of wikiEntries) checkPostProject(e, 'wiki');

  const exported = [...projectEntries, ...(nowEntry ? [nowEntry] : []), ...postEntries, ...wikiEntries, ...logEntries];
  exported.forEach(checkSize);
  for (const e of exported) {
    const problem = parseLimitProblem(e.content);
    if (problem) throw new ExportDataError(e.id, `body has ${problem}`);
  }
  const findings = exported.flatMap(lintEntry);
  if (findings.length > 0) throw new ExportLintError(findings);

  // Slugs: in id order, first claim wins; later collisions get `-<id>`, which must not collide with anything.
  // A pinned metadata.site.slug is reserved (two equal pins fail); title slugs that collide get `-<id>`.
  const cardItems = projectEntries.map((entry) => ({ entry, pinned: cardSlug(entry).pinned }));
  const cardNames = assignNames(cardItems, (c) => c.pinned ?? slugify(c.entry.title), (c) => c.pinned !== undefined, 'card slug');
  const cards = cardItems.map((c) => ({ entry: c.entry, slug: cardNames.get(c)!, parsed: parseBody(c.entry.content) }));
  const nowText = nowEntry ? nowBody(nowEntry) : '';
  const posts = assignPostFiles([
    ...postEntries.map((e) => planPost(e, 'post')),
    ...wikiEntries.map((e) => planPost(e, 'wiki')),
  ]);
  const { plans: logs, warnings } = planLogs(
    logEntries,
    cards.map((c) => ({ slug: c.slug, project: c.entry.project_id })),
    retiredCards,
    opts.now ?? new Date(),
  );

  // Dates (quirk tvch546a): a card's `updated:` is the newest of its last content change (title/body/status, from the
  // revision history) and its newest published log; Now uses its last content change. Metadata-only edits never count.
  const newestLog = new Map<string, string>();
  for (const l of logs) if ((newestLog.get(l.card) ?? '') < l.date) newestLog.set(l.card, l.date);
  const cardDates = new Map<string, string>();
  for (const c of cards) {
    const content = await contentDay(opts, c.entry.id);
    const logDay = newestLog.get(c.slug) ?? '';
    cardDates.set(c.entry.id, logDay > content ? logDay : content);
  }
  const nowDay = nowEntry ? await contentDay(opts, nowEntry.id) : '';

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
    const body = rewriteImages(parsed.body, imageFiles, '../../assets/brain/', entry, opts.baseUrl);
    planned.set(`${PROJECTS_DIR}/${slug}.md`, renderProject(entry, mapStatus(entry.status)!, parsed, body, cardDates.get(entry.id)!));
  }
  if (nowEntry) {
    const body = rewriteImages(nowText, imageFiles, '../assets/brain/', nowEntry, opts.baseUrl);
    planned.set(NOW_FILE, withBody([`updated: ${nowDay}`], body));
  }
  for (const p of [...posts, ...logs]) {
    planned.set(p.file, withBody(p.front, rewriteImages(p.body, imageFiles, assetPrefix(p.file), p.entry, opts.baseUrl)));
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
    warnings,
  };
}
