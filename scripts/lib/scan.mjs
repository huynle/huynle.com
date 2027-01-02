import { htmlToHast } from 'satteri';

/**
 * Fail-closed checks for the built site: nothing private, secret, or unpublished may reach dist/.
 * Pure functions; scripts/verify-dist.mjs does the file walking.
 */

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const NOT_BEFORE = '(?<![\\d.])';
const NOT_AFTER = '(?![\\d]|\\.\\d)';

/** @type {{ rule: string, pattern: RegExp }[]} */
const RULES = [
  {
    rule: 'private-ipv4',
    pattern: new RegExp(
      `${NOT_BEFORE}(?:10\\.${OCTET}|172\\.(?:1[6-9]|2\\d|3[01])|192\\.168)\\.${OCTET}\\.${OCTET}${NOT_AFTER}`,
      'g',
    ),
  },
  { rule: 'tailnet-host', pattern: /(?<![a-z0-9-])[a-z0-9-]+\.ts\.net\b/gi }, // lookbehind: linear
  {
    rule: 'email',
    // Skips asset names like "logo@2x.png" by refusing file-extension "TLDs". The lookbehind makes the scan start
    // only at the beginning of a run, which keeps it linear on long inputs without an "@".
    pattern:
      /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?!(?:png|jpe?g|gif|webp|avif|svg|css|js|mjs|woff2?)\b)[A-Za-z]{2,}\b/g,
  },
  {
    rule: 'token',
    pattern:
      /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{22,}|sk-(?:[A-Za-z]+-)?[A-Za-z0-9_-]{20,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abposr]-[A-Za-z0-9-]{10,})/g,
  },
  // Brain access (brn_) and refresh (brr_) tokens, any case.
  { rule: 'token', pattern: /(?<![A-Za-z0-9_])br[nr]_[A-Za-z0-9_-]{12,}/gi },
  // JSON Web Tokens: base64url header and payload (both `{"…` → `eyJ`), then a signature.
  { rule: 'token', pattern: /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  // `Bearer <credential>`, also when the credential starts on the next line.
  { rule: 'bearer-token', pattern: /(?<![A-Za-z])bearer(?:[ \t]+|[ \t]*\r?\n[ \t]*)[A-Za-z0-9._~+/=-]{16,}/gi },
  {
    rule: 'secret-assignment',
    // A secret keyword (a whole word, `_` allowed before it: BRAIN_TOKEN), an assignment operator `=`/`:` (quotes and
    // one line break allowed around it), then a long hex value, or a long base64-ish value containing a digit (so a long identifier isn't one). Without an operator
    // nothing fires, so prose like "the key commit was <sha>" is fine.
    pattern:
      /(?<![A-Za-z0-9])(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret|private[_-]?key|credentials?)["']?[ \t]*[:=][ \t]*(?:\r?\n[ \t]*)?["']?(?:[A-Fa-f0-9]{32,}|(?=[A-Za-z0-9+/_-]*\d)[A-Za-z0-9+/_-]{32,}={0,2})(?![A-Za-z0-9+/_=-])/gi,
  },
  { rule: 'private-key', pattern: /-----BEGIN [A-Z0-9 ]*-----/g },
];

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wholeWord = (slug) => new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(slug)}(?![A-Za-z0-9_-])`, 'g');

/**
 * @param {string} text
 * @param {{ draftSlugs?: string[] }} [options]
 * @returns {{ rule: string, match: string }[]}
 */
export function scanText(text, { draftSlugs: slugs = [] } = {}) {
  const findings = [];
  for (const { rule, pattern } of RULES) {
    for (const m of text.matchAll(pattern)) findings.push({ rule, match: m[0] });
  }
  for (const slug of slugs) {
    for (const m of text.matchAll(wholeWord(slug))) findings.push({ rule: 'draft-slug', match: m[0] });
  }
  return findings;
}

const FORBIDDEN_ANYWHERE = new Set(['base', 'form', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal']);
/** Allowed in the layout (header icons) but never inside content (`.prose`). */
const FORBIDDEN_IN_PROSE = new Set(['svg', 'math', 'script', 'meta', 'link', 'template', 'noscript']);
/** The flowcharts drawn by site/flowchart.blood: these shapes and attributes, nothing else. */
const FLOWCHART_PARTS = new Set(['rect', 'polygon', 'path', 'text']);
const FLOWCHART_ATTRS = new Set([
  'className', 'role', 'ariaLabel', 'aria-label', 'viewBox', 'width', 'height', 'x', 'y', 'rx', 'points', 'd',
]);
function isFlowchartSvg(svg, parent) {
  if (parent?.tagName !== 'figure' || !(parent.properties?.className ?? []).includes('flowchart')) return false;
  const plain = (node) => Object.keys(node.properties ?? {}).every((k) => FLOWCHART_ATTRS.has(k));
  return (
    plain(svg) &&
    (svg.children ?? []).every(
      (c) =>
        c.type === 'text' ||
        (c.type === 'element' && FLOWCHART_PARTS.has(c.tagName) && plain(c) && (c.children ?? []).every((t) => t.type === 'text')),
    )
  );
}
const URL_PROPS = ['href', 'src', 'action', 'formAction', 'data', 'poster', 'cite', 'background', 'longDesc', 'ping', 'xLinkHref', 'srcSet'];
const SAFE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif)[;,]/;

/** URL scheme as a browser sees it: ASCII whitespace and controls are ignored, case-insensitive. */
function scheme(url) {
  const cleaned = String(url).replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
  return cleaned.match(/^([a-z][a-z0-9+.-]*):/)?.[1] ?? null;
}

const short = (node) => {
  const attrs = Object.entries(node.properties ?? {}).map(([k, v]) => ` ${k}="${String(v).slice(0, 40)}"`).join('');
  return `<${node.tagName}${attrs}>`.slice(0, 100);
};

/**
 * Allowlist check of a built HTML page, on a real HTML parse (Sätteri / html5 tree builder, entities decoded):
 * - nowhere: base, form, iframe, frame(set), object, embed, applet, portal; `<style>` elements; `<meta http-equiv>`;
 *   `on*` or `style` attributes; javascript:/vbscript:/data: URLs (except data:image/raster in img src);
 *   leftover Brain `attachment:` URLs; inline scripts; scripts not loaded from this origin;
 * - meta/link only inside `<head>`; svg/math/script/meta/link/template/noscript never inside `.prose` content
 *   (except the SVG of a generated flowchart, which may hold only plain shapes and text).
 * @param {string} html
 * @returns {{ rule: string, match: string }[]}
 */
export function scanHtml(html) {
  const findings = [];
  const add = (rule, node) => findings.push({ rule, match: short(node) });
  const walk = (node, inHead, inProse, parent) => {
    if (node.type === 'element') {
      const tag = node.tagName.toLowerCase();
      const props = node.properties ?? {};
      const classes = Array.isArray(props.className) ? props.className : [];
      if (tag === 'head') inHead = true;
      if (FORBIDDEN_ANYWHERE.has(tag)) add('forbidden-element', node);
      if (tag === 'style') add('inline-style', node);
      if (tag === 'meta' && ('httpEquiv' in props || 'http-equiv' in props)) add('meta-http-equiv', node);
      if ((tag === 'meta' || tag === 'link') && !inHead) add('forbidden-element', node);
      if (inProse && FORBIDDEN_IN_PROSE.has(tag) && !(tag === 'svg' && isFlowchartSvg(node, parent))) add('forbidden-element', node);
      if (tag === 'script') {
        const body = (node.children ?? []).map((c) => c.value ?? '').join('').trim();
        const src = typeof props.src === 'string' ? props.src : '';
        if (body !== '' || src === '') add('inline-script', node);
        else if (!/^\/(?!\/)/.test(src)) add('external-script', node);
      }
      for (const [key, value] of Object.entries(props)) {
        if (/^on/i.test(key)) add('event-handler', node);
        if (key === 'style') add('style-attr', node);
        if (!URL_PROPS.includes(key)) continue;
        for (const url of Array.isArray(value) ? value : [value]) {
          const s = scheme(url);
          if (s === 'attachment') add('attachment-url', node);
          else if (s === 'javascript' || s === 'vbscript') add('unsafe-url', node);
          else if (s === 'data' && !(tag === 'img' && key === 'src' && SAFE_DATA_IMAGE.test(String(url).trim().toLowerCase()))) {
            add('unsafe-url', node);
          }
        }
      }
      if (classes.includes('prose')) inProse = true;
    }
    for (const child of node.children ?? []) walk(child, inHead && node.tagName !== 'body', inProse, node);
  };
  walk(htmlToHast(html), false, false);
  return findings;
}

/**
 * @param {string} relPath path of an output file relative to dist/
 * @param {string[]} slugs
 */
export function scanPath(relPath, slugs) {
  return slugs.filter((slug) => wholeWord(slug).test(relPath)).map((slug) => ({ rule: 'draft-slug', match: slug }));
}

/**
 * Slugs (path under the posts dir, without extension) of sources whose frontmatter sets `draft: true`.
 * @param {{ path: string, content: string }[]} sources
 */
export function draftSlugs(sources) {
  return sources
    .filter(({ content }) => {
      const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      return fm !== null && /^draft:\s*true\b/m.test(fm[1]);
    })
    .map(({ path }) => path.replace(/^.*?src\/content\/posts\//, '').replace(/\.mdx?$/, ''))
    .sort();
}
