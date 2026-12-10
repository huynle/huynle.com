/**
 * Render-level tests through the same Sätteri Markdown processor Astro uses (astro.config.mjs → markdownProcessor):
 * whatever a Brain entry contains, the rendered HTML only holds allowlisted elements, attributes and URL schemes.
 */
import { createSatteriMarkdownProcessor } from '@astrojs/markdown-satteri';
import { htmlToHast } from 'satteri';
import { describe, expect, it } from 'vitest';
import { markdownProcessorOptions, shikiConfig } from '../src/lib/markdown-pipeline.mjs';

const processor = await createSatteriMarkdownProcessor({
  syntaxHighlight: 'shiki',
  shikiConfig,
  ...markdownProcessorOptions,
});
const render = async (md: string) => (await processor.render(md)).code;

type El = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: El[]; value?: string };
function elements(html: string): El[] {
  const out: El[] = [];
  const walk = (n: El) => {
    if (n.type === 'element') out.push(n);
    (n.children ?? []).forEach(walk);
  };
  walk(htmlToHast(html, { fragment: true }) as El);
  return out;
}

const FORBIDDEN = ['meta', 'base', 'form', 'link', 'style', 'script', 'iframe', 'object', 'embed', 'svg', 'math', 'input:not-checkbox'];
const URL_PROPS = ['href', 'src', 'action', 'formAction', 'data', 'poster', 'cite', 'xLinkHref'];

/** Every problem the rendered HTML would have under the strict CSP / allowlist. */
function problems(html: string): string[] {
  const found: string[] = [];
  for (const el of elements(html)) {
    const tag = el.tagName!;
    if (FORBIDDEN.includes(tag)) found.push(`element ${tag}`);
    if (tag === 'input' && el.properties?.type !== 'checkbox') found.push('element input');
    for (const [key, value] of Object.entries(el.properties ?? {})) {
      if (/^on/i.test(key)) found.push(`attr ${key}`);
      if (key === 'style') found.push('attr style');
      if (URL_PROPS.includes(key)) {
        const url = String(value).replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
        const scheme = url.match(/^([a-z][a-z0-9+.-]*):/)?.[1];
        if (scheme && !['http', 'https', 'mailto'].includes(scheme)) found.push(`${key} ${scheme}:`);
      }
    }
  }
  if (/attachment:/.test(html.replace(/<code[\s\S]*?<\/code>/g, ''))) found.push('attachment: url');
  return found;
}

describe('sanitized Markdown rendering: known bypasses', () => {
  it.each([
    ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://evil.example">'],
    ['indented fence trick', 'Text\n    ```\n<script src="https://evil.example/x.js"></script>\n<iframe src="https://evil.example"></iframe>\n'],
    ['quoted > then onerror', 'x <img src="a>b" onerror="alert(1)"> y'],
    ['entity javascript: definition', '[x][r]\n\n[r]: jav&#x61;script:alert(1)\n'],
    ['tab javascript: link', '[y](<java\tscript:alert(1)>) and <a href="java&#9;script:alert(1)">z</a>'],
    ['svg onload', '<svg onload="alert(1)"><circle r="1"/></svg>'],
    ['iframe', '<iframe src="https://evil.example"></iframe>'],
    ['form', '<form action="https://evil.example"><input name="q"><button>go</button></form>'],
    ['base', '<base href="https://evil.example/">'],
    ['link', '<link rel="stylesheet" href="https://evil.example/x.css">'],
    ['style element and attr', '<style>body{display:none}</style><p style="color:red">x</p>'],
    ['object/embed/math', '<object data="x.swf"></object><embed src="x.swf"><math><mi>x</mi></math>'],
    ['data: and vbscript: urls', '[a](data:text/html,<script>x</script>) <a href="vbscript:x">b</a> <img src="data:image/svg+xml,x">'],
    ['event handler on allowed tag', '<details ontoggle="alert(1)"><summary onclick="x()">s</summary>t</details>'],
  ])('%s renders without unsafe markup', async (_name, md) => {
    expect(problems(await render(md))).toEqual([]);
  });

  it('keeps the text of removed elements harmlessly or drops it', async () => {
    const html = await render('<script>alert(1)</script>\n\nAfter.');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('After.');
  });
});

describe('sanitized Markdown rendering: legitimate markup survives', () => {
  it('keeps Shiki highlighting as classes (no inline style) and the astro-code pre', async () => {
    const html = await render('```js\nconst a = 1;\n```\n');
    expect(html).toMatch(/<pre class="astro-code dracula" tabindex="0" data-language="js">/);
    expect(html).toMatch(/<span class="line"><span class="sk-ff79c6">const<\/span>/);
    expect(html).not.toMatch(/style=/);
  });

  it('keeps heading ids (for the ToC) and reports headings', async () => {
    const r = await processor.render('## First part\n\n### Sub part\n');
    expect(r.code).toContain('<h2 id="first-part">First part</h2>');
    expect(r.metadata.headings.map((h: { slug: string }) => h.slug)).toEqual(['first-part', 'sub-part']);
  });

  it('keeps legacy raw HTML: br, sup, u, details/summary, lists, tables, task lists, images, links', async () => {
    const md = [
      'Line<br />two <sup>1</sup> <u>u</u>',
      '',
      '<details>',
      '<summary>More</summary>',
      'Hidden.',
      '</details>',
      '',
      '| a | b |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '- [x] done',
      '',
      '[http](http://example.org/a) [mail](mailto:me@example.org) [rel](/posts/x/#y) [hash](#top)',
      '',
      '![remote](https://example.org/a.png "Title")',
    ].join('\n');
    const html = await render(md);
    for (const s of ['<br>', '<sup>1</sup>', '<u>u</u>', '<details>', '<summary>More</summary>', '<table>', '<th>a</th>',
      '<input type="checkbox" checked disabled>', 'href="http://example.org/a"', 'href="mailto:me@example.org"',
      'href="/posts/x/#y"', 'href="#top"']) {
      expect(html).toContain(s);
    }
    expect(problems(html)).toEqual([]);
  });

  it('drops disallowed classes without leaving an empty class attribute, and junk tags but not their text', async () => {
    const html = await render('## <span class="org-todo todo">TODO</span> later\n\n<F2> Enter setup\n');
    expect(html).toContain('<span>TODO</span>');
    expect(html).not.toContain('class=""');
    expect(html).toContain('Enter setup');
    expect(html.toLowerCase()).not.toContain('<f2>');
  });

  it('keeps footnote links working (no double user-content- prefix)', async () => {
    const html = await render('a[^1]\n\n[^1]: note\n');
    expect(html).toContain('href="#user-content-fn-1"');
    expect(html).toContain('id="user-content-fn-1"');
    expect(html).not.toContain('user-content-user-content-');
  });

  it('keeps local images for Astro image optimization', async () => {
    const r = await processor.render('![Alt](../../assets/brain/x.webp "Cap")\n');
    expect(r.metadata.localImagePaths).toEqual(['../../assets/brain/x.webp']);
    expect(r.code).toContain('__ASTRO_IMAGE_');
  });
});
