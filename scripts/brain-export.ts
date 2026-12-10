#!/usr/bin/env node
// Usage: BRAIN_URL=https://brain.huynle.com BRAIN_TOKEN=... npm run brain:export
// Regenerates src/content/projects/*.md, src/content/now.md, src/content/posts/** (except draft-example.md),
// src/content/logs/*.md and src/assets/brain/* from Brain entries tagged `public` + `site-project` / `site-now` /
// `site-post` / `site-wiki` / `site-log`. Exits 2 (writing nothing) on a safety-lint finding or invalid metadata.
import { ExportDataError, ExportLintError, runExport } from './lib/brain-export.ts';

const baseUrl = process.env.BRAIN_URL;
const token = process.env.BRAIN_TOKEN;
if (!baseUrl || !token) {
  console.error('brain:export needs BRAIN_URL and BRAIN_TOKEN in the environment');
  process.exit(1);
}

try {
  const result = await runExport({ root: process.cwd(), baseUrl, token });
  console.log(
    `brain:export OK: ${result.projects} project(s), ${result.posts} post(s), ${result.wiki} wiki page(s), ` +
      `${result.logs} log(s), now ${result.now ? 'updated from Brain' : 'untouched (no site-now entry)'}; ` +
      `${result.written.length} written, ${result.deleted.length} deleted`,
  );
  for (const f of result.written) console.log(`  wrote   ${f}`);
  for (const f of result.deleted) console.log(`  deleted ${f}`);
  // Skipped logs (retired cards) are warnings: GitHub Actions shows them as annotations.
  for (const w of result.warnings) console.warn(process.env.GITHUB_ACTIONS ? `::warning::${w}` : `warning: ${w}`);
} catch (err) {
  if (err instanceof ExportLintError || err instanceof ExportDataError) {
    console.error(err.message);
    process.exit(2);
  }
  console.error(`brain:export FAILED: ${(err as Error).message}`);
  process.exit(1);
}
