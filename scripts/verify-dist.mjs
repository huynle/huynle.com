#!/usr/bin/env node
// Usage: node scripts/verify-dist.mjs [dist]
// Fails (exit 1) if the built site contains a draft post, private addresses, emails, secret-looking strings, or
// (in .html, on a real HTML parse) anything outside the HTML allowlist: inline scripts/styles, style= or on*=
// attributes, base/form/iframe/object/embed, meta http-equiv, javascript:/data: URLs, leftover attachment: URLs.
import { readFile } from 'node:fs/promises';
import { extname, relative } from 'node:path';
import { walk } from './lib/walk.mjs';
import { draftSlugs, scanHtml, scanPath, scanText } from './lib/scan.mjs';

const TEXT_EXTENSIONS = new Set(['.html', '.xml', '.txt', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest', '.map']);

const distDir = process.argv[2] ?? 'dist';
const postsDir = 'src/content/posts';

const postFiles = (await walk(postsDir)).filter((f) => /\.mdx?$/.test(f));
const slugs = draftSlugs(
  await Promise.all(postFiles.map(async (path) => ({ path, content: await readFile(path, 'utf8') }))),
);

const files = await walk(distDir);
let scanned = 0;
const problems = [];
for (const file of files) {
  const rel = relative(distDir, file);
  for (const f of scanPath(rel, slugs)) problems.push({ file: rel, ...f });
  if (!TEXT_EXTENSIONS.has(extname(file))) continue;
  scanned++;
  const text = await readFile(file, 'utf8');
  for (const f of scanText(text, { draftSlugs: slugs })) problems.push({ file: rel, ...f });
  if (extname(file) === '.html') for (const f of scanHtml(text)) problems.push({ file: rel, ...f });
}

if (problems.length > 0) {
  console.error(`verify:dist FAILED: ${problems.length} finding(s)`);
  for (const p of problems) console.error(`  ${p.file}: [${p.rule}] ${p.match}`);
  process.exit(1);
}
console.log(
  `verify:dist OK: ${files.length} files (${scanned} text) clean; ${slugs.length} draft slug(s) checked: ${slugs.join(', ') || 'none'}`,
);
