#!/usr/bin/env node
// Usage: npm run --silent brain:daylog < input.json
// input.json: {"body": "<page body>", "text": "<lines to log>", "date"?: "YYYY-MM-DD"}
// Appends a dated entry to the page's Logs section (scripts/lib/daylog.ts; default day = today in America/Denver).
// Prints {"body", "diff", "added", "unchanged", "offset", "insert", "length", "fnv1a", "newLength", "newFnv1a"}
// and exits 0 (body =
// input.body.slice(0, offset) + insert + input.body.slice(offset); fnv1a = 32-bit FNV-1a of input.body); exits 2 on unusable input (bad JSON or shape, a bad
// date, empty text, more than 1 MiB, or any other error: exit codes are only 0 and 2). No network: the caller saves the body to Brain.
import { addDayLog, asInsertion, fnv1a, insertionDiff } from './lib/daylog.ts';

const MAX_INPUT = 1024 * 1024;
// Last resort: nothing escapes as a crash; a failure is always exit 2 with one line.
process.on('uncaughtException', (err) => {
  console.error(`brain:daylog: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(2);
});
function usage(message: string, hint = true): never {
  // One line only: callers show it as the reason.
  console.error(`brain:daylog: ${message.replace(/\s+/g, ' ')}${hint ? ' (stdin: {"body", "text", "date"?})' : ''}`);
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

// Everything below runs in one try: any failure is exit 2 with a one-line message (never a stack trace).
let output: string;
try {
  const result = addDayLog(raw.body, (raw.date as string | undefined) ?? new Date(), raw.text);
  const diff = result.unchanged ? '' : insertionDiff(raw.body, result.body);
  // offset/insert let a caller apply the change to a fresh copy of the body after checking length + fnv1a;
  // newLength/newFnv1a let it check its own result before saving.
  const { offset, insert } = asInsertion(raw.body, result.body);
  output = JSON.stringify(
    {
      body: result.body, diff, added: result.added, unchanged: result.unchanged, offset, insert,
      length: raw.body.length, fnv1a: fnv1a(raw.body), newLength: result.body.length, newFnv1a: fnv1a(result.body),
    },
    null,
    2,
  );
} catch (err) {
  usage(err instanceof Error ? err.message : String(err), false);
}
console.log(output);
