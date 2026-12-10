#!/usr/bin/env node
// Usage: echo '{"kind":"log","title":"…","body":"…","tags":["site-log"],"project":"sprout"}' | npm run --silent brain:lint
// Pre-flight for agents: runs the exporter's per-entry checks (safety lint, parser limits, size, metadata.site, slug
// and kind rules) on ONE candidate entry read as JSON from stdin, without any network. Prints
// {"ok", "findings": [{"rule", "message"}], "url"?} and exits 0 when clean, 1 on any finding, 2 on unusable input
// (bad JSON or shape, more than 1 MiB), 4 on an internal error (the lint itself failed: treat as "lint unavailable").
// `url` is present only when there are no findings.
// Checks that need the rest of Brain (does the card exist, slug/path collisions, attachments) still run in the sync.
import { CANDIDATE_KINDS, lintCandidate, type Candidate } from './lib/brain-export.ts';

function usage(message: string): never {
  console.error(`brain:lint: ${message}`);
  console.error('stdin: {"kind": "log|post|wiki|card|now", "title": "…", "body": "…", "tags"?: [], "metadata"?: {}, "project"?: "…"}');
  process.exit(2);
}

/** Brain bodies + metadata are capped at 256 KiB by the export; 1 MiB leaves room for JSON escaping. */
const MAX_INPUT = 1024 * 1024;

const chunks: Buffer[] = [];
let size = 0;
for await (const chunk of process.stdin) {
  size += (chunk as Buffer).length;
  if (size > MAX_INPUT) usage('stdin is larger than 1 MiB');
  chunks.push(chunk as Buffer);
}
let input: unknown;
try {
  input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
} catch {
  usage('stdin is not valid JSON');
}
if (!input || typeof input !== 'object' || Array.isArray(input)) usage('stdin must be a JSON object');
const raw = input as Record<string, unknown>;
if (!(CANDIDATE_KINDS as readonly unknown[]).includes(raw.kind)) usage(`kind must be one of ${CANDIDATE_KINDS.join(', ')}`);
if (typeof raw.title !== 'string' || typeof raw.body !== 'string') usage('title and body must be strings');
if (raw.tags !== undefined && (!Array.isArray(raw.tags) || raw.tags.some((t) => typeof t !== 'string'))) {
  usage('tags must be a list of strings');
}
if (raw.metadata !== undefined && raw.metadata !== null && (typeof raw.metadata !== 'object' || Array.isArray(raw.metadata))) {
  usage('metadata must be an object');
}
if (raw.project !== undefined && raw.project !== null && typeof raw.project !== 'string') usage('project must be a string');

const candidate: Candidate = {
  kind: raw.kind as Candidate['kind'],
  title: raw.title,
  body: raw.body,
  tags: raw.tags as string[] | undefined,
  metadata: (raw.metadata ?? undefined) as Record<string, unknown> | undefined,
  project: (raw.project ?? undefined) as string | undefined,
};
let result: ReturnType<typeof lintCandidate>;
try {
  result = lintCandidate(candidate);
} catch (err) {
  console.error(`brain:lint: internal error, the lint did not run: ${(err as Error).name}`);
  process.exit(4);
}
console.log(JSON.stringify({ ok: result.findings.length === 0, ...result }, null, 2));
process.exit(result.findings.length === 0 ? 0 : 1);
