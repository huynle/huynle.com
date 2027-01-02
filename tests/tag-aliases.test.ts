import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

describe('merged tags', () => {
  const source = readFileSync('site/curated.blood', 'utf8');
  const table = source.match(/TAG_ALIASES[^=]*=\s*\[([\s\S]*?)\n\]/)?.[1] ?? '';
  const aliases = [...table.matchAll(/\("([^"]+)",\s*"([^"]+)"\)/g)].map(([, from, to]) => [slug(from), slug(to)]);
  const nginx = readFileSync('nginx.conf', 'utf8');

  it('reads the alias table', () => expect(aliases.length).toBeGreaterThan(0));
  it.each(aliases)('redirects /tags/%s/ to /tags/%s/', (from, to) => {
    expect(nginx).toContain(`location = /tags/${from}/ { return 301 /tags/${to}/; }`);
  });
});
