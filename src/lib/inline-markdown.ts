/**
 * Linear-time replacements for the regexes that turn Markdown into plain text (summaries in the Brain exporter,
 * the build-time search index). Each function reproduces its regex's result exactly, including JavaScript's
 * leftmost-match, resume-after-match `replace(/…/g)` semantics (tests/export-perf.test.ts checks this against the
 * regexes on 20,000 random inputs), but finds closing delimiters with precomputed "next occurrence" tables instead of
 * re-scanning from every opening bracket, which made the regexes quadratic (255 KiB of `[` took ~25 s).
 *
 * Plain TypeScript with no dependencies: imported by src/ (Astro) and scripts/ (node type stripping).
 */

/** next[i] = index of the first `ch` at or after i, or -1. Built once, O(n). */
function nextIndex(s: string, ch: string): Int32Array {
  const next = new Int32Array(s.length + 1);
  next[s.length] = -1;
  for (let i = s.length - 1; i >= 0; i--) next[i] = s[i] === ch ? i : next[i + 1];
  return next;
}

/**
 * Shared engine for `![?]\[[^\]]{min,}\]\([^)]*\)`: at each position, the bracket text is everything up to the
 * FIRST `]` (a negated class can't skip one), then `(` must follow and the FIRST later `)` closes it. So every
 * candidate is decided in O(1) with the tables, and the scan resumes after each match like `replace(/…/g)`.
 */
function replaceBracketed(
  s: string,
  bang: boolean,
  minText: number,
  replacement: (text: string) => string,
): string {
  const closeBracket = nextIndex(s, ']');
  const closeParen = nextIndex(s, ')');
  let out = '';
  let copied = 0;
  let i = 0;
  while (i < s.length) {
    const open = bang ? i + 1 : i;
    if ((bang && s[i] !== '!') || s[open] !== '[') {
      i++;
      continue;
    }
    const close = open + 1 <= s.length ? closeBracket[open + 1] : -1;
    if (close === -1 || close - (open + 1) < minText || s[close + 1] !== '(') {
      i++;
      continue;
    }
    const end = close + 2 <= s.length ? closeParen[close + 2] : -1;
    if (end === -1) {
      i++;
      continue;
    }
    out += s.slice(copied, i) + replacement(s.slice(open + 1, close));
    copied = end + 1;
    i = end + 1;
  }
  return copied === 0 ? s : out + s.slice(copied);
}

/** ≡ `s.replace(/!\[[^\]]*\]\([^)]*\)/g, replacement)` — Markdown images. */
export function dropMarkdownImages(s: string, replacement: string): string {
  return replaceBracketed(s, true, 0, () => replacement);
}

/** ≡ `s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')` — inline links become their text. */
export function unwrapMarkdownLinks(s: string): string {
  return replaceBracketed(s, false, 1, (text) => text);
}

/** ≡ `s.replace(/<[^>]+>/g, replacement)` — tag-like `<…>` runs. */
export function dropTags(s: string, replacement: string): string {
  const close = nextIndex(s, '>');
  let out = '';
  let copied = 0;
  let i = 0;
  while (i < s.length) {
    if (s[i] !== '<' || i + 1 >= s.length || s[i + 1] === '>') {
      i++;
      continue;
    }
    const end = close[i + 1];
    if (end === -1) {
      i++;
      continue;
    }
    out += s.slice(copied, i) + replacement;
    copied = end + 1;
    i = end + 1;
  }
  return copied === 0 ? s : out + s.slice(copied);
}

/** ≡ `s.replace(/```[\s\S]*?```/g, replacement)` — fenced code (lazy: the next ``` closes). */
export function replaceFencedCode(s: string, replacement: string): string {
  let out = '';
  let copied = 0;
  let i = s.indexOf('```');
  while (i !== -1) {
    const end = s.indexOf('```', i + 3);
    // No closing fence after i means none after any later opener either: stop (keeps this linear).
    if (end === -1) break;
    out += s.slice(copied, i) + replacement;
    copied = end + 3;
    i = s.indexOf('```', copied);
  }
  return copied === 0 ? s : out + s.slice(copied);
}
