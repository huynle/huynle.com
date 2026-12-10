#!/usr/bin/env node
// Usage: node scripts/brain-import-legacy.ts <out-dir>
//
// One-time migration helper (decision en8vv5v8): reads the Hugo-era posts in src/content/posts (all but the
// draft-example.md fixture) and the images they use in src/assets/legacy, and writes a manifest for the Brain import:
//
//   <out-dir>/manifest.json   [{ source, project, type, status, title, tags, metadata, body, images }]
//   <out-dir>/images/<file>   copies of every referenced image
//
// It never talks to Brain and writes nothing in the repo, so it is a dry run by construction; it prints a summary.
// The import itself creates one Brain entry per manifest item (project `writing` or `wiki`), uploads each image as
// an attachment on the first entry that uses it, and rewrites `attachment:{{legacy:<file>}}` with `linkAttachments`.
// It is idempotent on `metadata.source`: items whose source already exists in Brain (tag import:legacy-hugo-2026-12)
// are skipped. See README › "Publishing from Brain".
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { lintEntry } from './lib/brain-export.ts';
import { planLegacyPost, type LegacyPlan } from './lib/legacy-import.ts';

const POSTS = 'src/content/posts';
const LEGACY = 'src/assets/legacy';
const SKIP = new Set([`${POSTS}/draft-example.md`]);
const MAX_ATTACHMENT = 2 * 1024 * 1024;

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) out.push(...(await walk(p)));
    else if (/\.mdx?$/.test(d.name)) out.push(relative(process.cwd(), p));
  }
  return out.sort();
}

const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node scripts/brain-import-legacy.ts <out-dir>');
  process.exit(1);
}

const plans: LegacyPlan[] = [];
const problems: string[] = [];
for (const source of await walk(POSTS)) {
  if (SKIP.has(source)) continue;
  try {
    const plan = planLegacyPost(source, await readFile(source, 'utf8'));
    const findings = lintEntry({
      id: source,
      title: plan.title,
      status: plan.status,
      content: plan.body,
      modified: '',
      tags: plan.tags,
      metadata: plan.metadata,
    });
    for (const f of findings) problems.push(`${source}: safety lint ${f.rule}`);
    plans.push(plan);
  } catch (err) {
    problems.push((err as Error).message);
  }
}

const used = new Set(plans.flatMap((p) => p.images));
const available = new Set(await readdir(LEGACY));
for (const file of used) {
  if (!available.has(file)) problems.push(`missing image ${LEGACY}/${file}`);
  else if ((await stat(join(LEGACY, file))).size > MAX_ATTACHMENT) problems.push(`image over 2 MiB: ${file}`);
}
const paths = new Set<string>();
for (const p of plans) {
  if (paths.has(p.metadata.site.path)) problems.push(`duplicate path ${p.metadata.site.path}`);
  paths.add(p.metadata.site.path);
}

if (problems.length > 0) {
  console.error(`brain-import-legacy: ${problems.length} problem(s); no manifest written`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(2);
}

await mkdir(join(outDir, 'images'), { recursive: true });
for (const file of [...used].sort()) await copyFile(join(LEGACY, file), join(outDir, 'images', file));
await writeFile(join(outDir, 'manifest.json'), JSON.stringify(plans, null, 2) + '\n');

const count = (pred: (p: LegacyPlan) => boolean) => plans.filter(pred).length;
const bySection = new Map<string, number>();
for (const p of plans) bySection.set(p.metadata.site.section ?? 'posts', (bySection.get(p.metadata.site.section ?? 'posts') ?? 0) + 1);
console.log(`brain-import-legacy (dry run): ${plans.length} entries → ${outDir}/manifest.json`);
console.log(`  project writing: ${count((p) => p.project === 'writing')}, project wiki: ${count((p) => p.project === 'wiki')}`);
console.log(`  by section: ${[...bySection].map(([s, n]) => `${s} ${n}`).join(', ')}`);
console.log(`  images: ${used.size} referenced of ${available.size} in ${LEGACY}` +
  (available.size > used.size ? ` (unreferenced: ${[...available].filter((f) => !used.has(f)).sort().join(', ')})` : ''));
console.log(`  entries with images: ${count((p) => p.images.length > 0)}`);
