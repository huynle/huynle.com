// @ts-check
import { satteri } from '@astrojs/markdown-satteri';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { markdownProcessorOptions, shikiConfig } from './src/lib/markdown-pipeline.mjs';

export default defineConfig({
  site: 'https://huynle.com',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  integrations: [mdx(), sitemap({ filter: (page) => !page.endsWith('/404/') })],
  markdown: {
    // Shiki without inline styles + an HTML allowlist (hast-util-sanitize / rehype-sanitize schema) for every
    // Markdown collection (posts, wiki, logs, projects, now). See src/lib/markdown-pipeline.mjs.
    shikiConfig,
    processor: satteri(markdownProcessorOptions),
  },
});
