// @ts-check
/**
 * The Markdown pipeline shared by astro.config.mjs and the tests: Shiki without inline styles, and an HTML allowlist
 * (hast-util-sanitize, the engine of rehype-sanitize, with a schema based on GitHub's) applied to EVERY rendered
 * Markdown document (posts, wiki, logs, project cards, Now). Astro 7 renders Markdown with Sätteri, which does not
 * run `markdown.rehypePlugins`, so the sanitizer is a Sätteri hast plugin on `markdown.processor`.
 *
 * Order inside Sätteri: highlight (Shiki) → sanitize (this) → image marker (Astro image optimization) → heading ids
 * (ToC). Sanitizing after Shiki lets the schema allow exactly Shiki's classes; ids and image markers are added after.
 * `features.rawHtml` parses raw HTML into real elements first, so it is sanitized like everything else instead of
 * being passed through verbatim.
 */
import { defaultSchema, sanitize } from 'hast-util-sanitize';

/**
 * Strip inline `style="..."` from Shiki `<pre>` and token `<span>` elements so built HTML stays
 * compatible with a strict `style-src 'self'` CSP. Token colors map to `.sk-*` classes in global.css.
 * @type {import('shiki').ShikiTransformer}
 */
export const shikiNoInlineStyle = {
  name: 'no-inline-style',
  pre(node) {
    delete node.properties.style;
  },
  span(node) {
    const raw = typeof node.properties.style === 'string' ? node.properties.style : '';
    if (!raw) return;
    /** @type {string[]} */
    const classes = [];
    for (const decl of raw.split(';')) {
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl.slice(idx + 1).trim().toLowerCase();
      if (prop === 'color' && /^#[0-9a-f]{6}$/.test(val)) {
        classes.push(`sk-${val.slice(1)}`);
      } else if (prop === 'font-style' && val === 'italic') {
        classes.push('sk-i');
      } else if (prop === 'font-weight' && (val === 'bold' || Number(val) >= 600)) {
        classes.push('sk-b');
      } else if (prop === 'text-decoration' && val.includes('underline')) {
        classes.push('sk-u');
      }
    }
    delete node.properties.style;
    if (classes.length) {
      const prev = node.properties.className ?? node.properties.class;
      const list = Array.isArray(prev) ? prev.map(String) : prev ? String(prev).split(/\s+/) : [];
      node.properties.className = [...list, ...classes];
    }
  },
};

/** @type {{ theme: 'dracula', transformers: import('shiki').ShikiTransformer[] }} */
export const shikiConfig = { theme: 'dracula', transformers: [shikiNoInlineStyle] };

const PREFIX = defaultSchema.clobberPrefix ?? 'user-content-';
const ELEMENTS_DROPPED_WITH_CONTENT = ['script', 'style', 'svg', 'math', 'iframe', 'object', 'template', 'noscript', 'textarea'];

/**
 * GitHub's default schema, extended only for what the site's content and Astro/Shiki output need. Everything else
 * (meta, base, form, link, style, script, iframe, object, embed, svg, math, all on* and style attributes, URL schemes
 * other than http/https/mailto, and data:/javascript: after entity decoding) is dropped.
 * @type {import('hast-util-sanitize').Schema}
 */
export const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'u', 'figure', 'figcaption'],
  attributes: {
    ...defaultSchema.attributes,
    a: [...(defaultSchema.attributes?.a ?? []), 'title'],
    img: [...(defaultSchema.attributes?.img ?? []), 'alt', 'title', 'width', 'height', 'loading', 'decoding'],
    // Shiki: <pre class="astro-code dracula" tabindex="0" data-language="js"> and <span class="line|sk-*">.
    pre: [['className', 'astro-code', 'dracula'], 'tabIndex', 'dataLanguage'],
    span: [['className', 'line', /^sk-(?:[0-9a-f]{6}|[ibu])$/]],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ['http', 'https', 'mailto'],
    src: ['http', 'https'],
  },
  strip: ELEMENTS_DROPPED_WITH_CONTENT,
};

/**
 * Sätteri's GFM output already prefixes footnote ids with `user-content-`; the sanitizer prefixes ids again for
 * DOM-clobbering protection. Undo the double prefix so footnote links keep working, and drop emptied class lists.
 * @param {any} node
 */
function tidy(node) {
  const props = node.properties;
  if (props) {
    // A class list whose values were all disallowed would serialize as `class=""`.
    if (Array.isArray(props.className) && props.className.length === 0) delete props.className;
    for (const key of ['id', 'name', 'ariaDescribedBy', 'ariaLabelledBy']) {
      const v = props[key];
      if (typeof v === 'string' && v.startsWith(PREFIX + PREFIX)) props[key] = v.slice(PREFIX.length);
      if (Array.isArray(v)) props[key] = v.map((x) => (typeof x === 'string' && x.startsWith(PREFIX + PREFIX) ? x.slice(PREFIX.length) : x));
    }
  }
  for (const child of node.children ?? []) tidy(child);
}

/**
 * Shiki's hast uses raw attribute names (`class`, `tabindex`, `data-language`) where hast proper uses property
 * names (`className`, `tabIndex`, `dataLanguage`). Normalize them so the schema sees one spelling.
 * @param {any} node
 */
function normalizeProperties(node) {
  const props = node.properties;
  if (props) {
    /** @type {Record<string, unknown>} */
    const next = {}; // rebuilt in the original key order so the serialized attribute order is unchanged
    for (const [key, raw] of Object.entries(props)) {
      let name = key;
      if (key === 'class') name = 'className';
      else if (key === 'tabindex') name = 'tabIndex';
      else if (/^data-[a-z0-9-]+$/.test(key)) {
        name = 'data' + key.slice(5).replace(/(^|-)([a-z0-9])/g, (_, _d, c) => c.toUpperCase());
      }
      const value = name === 'className' && typeof raw === 'string' ? raw.split(/\s+/).filter(Boolean) : raw;
      next[name] = name === 'className' && Array.isArray(next.className) ? [...next.className, ...value] : value;
    }
    node.properties = next;
  }
  for (const child of node.children ?? []) normalizeProperties(child);
}

/** Sätteri hast plugin: replaces the document with its sanitized copy. */
export const sanitizeHtmlPlugin = {
  name: 'sanitize-html',
  /** @param {any} root @param {any} ctx */
  before(root, ctx) {
    // Materialized Sätteri nodes are not structured-cloneable; a JSON copy yields a plain hast tree.
    const copy = JSON.parse(JSON.stringify(root));
    normalizeProperties(copy);
    const clean = sanitize(copy, sanitizeSchema);
    tidy(clean);
    ctx.replaceNode(root, clean);
  },
};

/** Sätteri processor options (astro.config.mjs: `markdown.processor: satteri(markdownProcessorOptions)`). */
export const markdownProcessorOptions = {
  hastPlugins: [sanitizeHtmlPlugin],
  features: { rawHtml: true },
};
