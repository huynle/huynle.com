#!/usr/bin/env node
// Usage: npm run --silent brain:daylog < input.json
// input.json: {"body": "<page body>", "text": "<lines to log>", "date"?: "YYYY-MM-DD"}
// Appends a dated entry to the page's Logs section (scripts/lib/daylog.ts; default day = today in America/Denver).
// Prints {"body", "diff", "added", "unchanged", "offset", "insert", "length", "fnv1a"} and exits 0 (body =
// input.body.slice(0, offset) + insert + input.body.slice(offset); fnv1a = 32-bit FNV-1a of input.body); exits 2 on unusable input (bad JSON or shape, a bad
// date, empty text, more than 1 MiB). No network: the caller saves the body to Brain.
import { addDayLog, asInsertion, fnv1a, insertionDiff } from './lib/daylog.ts';

const MAX_INPUT = 1024 * 1024;
function usage(message: string): never {
  console.error(`brain:daylog: ${message}`);
  console.error('stdin: {"body": "…", "text": "…", "date"?: "YYYY-MM-DD"}');
  process.exit(2);
}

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
if (typeof raw.body !== 'string' || typeof raw.text !== 'string') usage('body and text must be strings');
if (raw.date !== undefined && typeof raw.date !== 'string') usage('date must be YYYY-MM-DD');

let result: ReturnType<typeof addDayLog>;
try {
  result = addDayLog(raw.body, (raw.date as string | undefined) ?? new Date(), raw.text);
} catch (err) {
  usage((err as Error).message);
}
const diff = result.unchanged ? '' : insertionDiff(raw.body, result.body);
// offset/insert let a caller apply the change to a fresh copy of the body after checking length + fnv1a.
const { offset, insert } = asInsertion(raw.body, result.body);
console.log(
  JSON.stringify(
    { body: result.body, diff, added: result.added, unchanged: result.unchanged, offset, insert, length: raw.body.length, fnv1a: fnv1a(raw.body) },
    null,
    2,
  ),
);
