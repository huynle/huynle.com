import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { bundlePlanes } from '../scripts/build-planes.mjs';

it('public/js/planes.js matches its source (run `npm run build:planes`)', async () => {
  const committed = await readFile(new URL('../public/js/planes.js', import.meta.url), 'utf8');
  expect((await bundlePlanes()) === committed).toBe(true);
}, 30_000);
