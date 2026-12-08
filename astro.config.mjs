// @ts-check
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

/**
 * Strip inline `style="..."` from Shiki `<pre>` and token `<span>` elements so built HTML stays
 * compatible with a strict `style-src 'self'` CSP. Token colors map to `.sk-*` classes in global.css.
 * @type {import('shiki').ShikiTransformer}
 */
const shikiNoInlineStyle = {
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

export default defineConfig({
  site: 'https://huynle.com',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  integrations: [mdx(), sitemap({ filter: (page) => !page.endsWith('/404/') })],
  markdown: {
    shikiConfig: {
      theme: 'dracula',
      transformers: [shikiNoInlineStyle],
    },
  },
});
