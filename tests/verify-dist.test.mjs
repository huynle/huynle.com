import { describe, expect, it } from 'vitest';
import { draftSlugs, scanHtml, scanPath, scanText } from '../scripts/lib/scan.mjs';

const rules = (text, opts) => scanText(text, opts).map((f) => f.rule);

describe('scanText', () => {
  it('passes clean public HTML', () => {
    const html =
      '<a href="https://github.com/huynle">GitHub</a> <p>Version 1.2.3, 10 items, @font-face, user@2x.png</p>';
    expect(scanText(html)).toEqual([]);
  });

  it.each([
    ['10.0.12.4', 'private-ipv4'],
    ['host 172.16.0.1 up', 'private-ipv4'],
    ['172.31.255.254', 'private-ipv4'],
    ['192.168.1.20', 'private-ipv4'],
  ])('flags private IPv4 %s', (text, rule) => {
    expect(rules(text)).toContain(rule);
  });

  it('does not flag public or out-of-range addresses', () => {
    expect(rules('8.8.8.8 172.32.0.1 172.15.0.1 1.10.0.0.1')).toEqual([]);
  });

  it('flags tailnet hostnames', () => {
    expect(rules('ssh amos.tail1234.ts.net')).toContain('tailnet-host');
  });

  it('flags email addresses', () => {
    expect(rules('mail me: someone@example.com')).toContain('email');
  });

  it.each([
    ['ghp_' + 'a'.repeat(36), 'token'],
    ['gho_' + 'B'.repeat(36), 'token'],
    ['github_pat_' + 'c'.repeat(40), 'token'],
    ['sk-' + 'd'.repeat(32), 'token'],
    ['AKIA' + 'ABCDEFGHIJKLMNOP', 'token'],
    ['-----BEGIN PRIVATE KEY-----', 'private-key'],
  ])('flags secret-looking string %s', (text, rule) => {
    expect(rules(text)).toContain(rule);
  });

  it('does not treat words ending in "sk-" as keys', () => {
    expect(rules('class="task-list-item-checkbox-container-wrapper"')).toEqual([]);
  });

  it('flags a draft slug as a whole word only', () => {
    expect(rules('<a href="/posts/secret-plan/">', { draftSlugs: ['secret-plan'] })).toContain('draft-slug');
    expect(rules('<a href="/posts/secret-plan-v2/">', { draftSlugs: ['secret-plan'] })).toEqual([]);
  });
});

describe('scanText: Brain tokens and secret assignments', () => {
  const tail = 'Ab3_dE5-fG7hJ9kL2mN4pQ6rS8tV0wX'; // 32 chars, built here so no token literal is committed
  it.each([
    ['brn_' + tail, 'token'],
    ['brr_' + tail, 'token'],
    ['use brn_' + tail.slice(0, 16) + ' now', 'token'],
    ['Authorization: Bearer ' + tail, 'bearer-token'],
    ['curl -H "authorization: bearer ' + tail.slice(0, 20) + '"', 'bearer-token'],
    ['BRAIN_TOKEN=brn_' + tail, 'token'],
    ['BRAIN_TOKEN=brn_' + tail, 'secret-assignment'],
    ['password=' + 'deadbeef'.repeat(5), 'secret-assignment'],
    ['api_key: ' + 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0NTY3ODkw', 'secret-assignment'],
    ['"secret":"' + 'Zx9'.repeat(12) + '"', 'secret-assignment'],
  ])('flags %s as %s', (text, rule) => {
    expect(rules(text)).toContain(rule);
  });

  it('does not flag ordinary prose or code that mentions tokens and passwords', () => {
    const text = [
      'Rotate the token every 90 days and set a password in the UI; the token budget was fine.',
      'const token = await getToken(); headers.authorization = `Bearer ${token}`;',
      'password: hunter2 (just kidding), api_key: <your key here>, BRAIN_TOKEN=... npm run brain:export',
      'The Bearer scheme is described in RFC 6750. brn_short is not a token.',
      'Commit https://github.com/huynle/x/commit/' + 'abcdef12'.repeat(5),
    ].join('\n');
    expect(scanText(text)).toEqual([]);
  });

  it('stays linear on pathological input (100 KB in well under a second)', () => {
    const inputs = ['a.'.repeat(50_000), 'a'.repeat(100_000) + '@', 'token '.repeat(17_000), 'x@' + 'a.'.repeat(50_000)];
    for (const input of inputs) {
      const t0 = performance.now();
      scanText(input);
      expect(performance.now() - t0).toBeLessThan(1000);
    }
  });
});

describe('scanText round 3: more token shapes, no SHA false positives', () => {
  const tail = 'Ab3dE5fG7hJ9kL2mN4pQ'; // built at runtime: no token literal in git
  const sha = 'a3f9c0e1b2d4'.repeat(3) + 'abcd'; // 40 hex
  it.each([
    ['BRN_' + tail, 'token'],
    ['Brr_' + tail.slice(0, 12), 'token'],
    ['Authorization: Bearer\n  ' + tail + 'xyz', 'bearer-token'],
    ['password =\n  ' + 'deadbeef'.repeat(5), 'secret-assignment'],
    ['client_secret: ' + 'Q9w8E7r6T5y4U3i2O1p0Aa1Bb2Cc3Dd4', 'secret-assignment'],
    ['ASIA' + 'QWERTYUIOPASDFGH', 'token'],
    ['AIza' + 'Sy' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q', 'token'],
    ['eyJhbGciOiJIUzI1NiJ9' + '.' + 'eyJzdWIiOiIxMjM0NTY3ODkwIn0' + '.' + 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U', 'token'],
  ])('flags %s as %s', (text, rule) => {
    expect(rules(text)).toContain(rule);
  });

  it('does not flag git SHAs in prose or code', () => {
    const text = [
      `The key commit was ${sha}, and the token budget held.`,
      `git revert ${sha}`,
      `const key = "${sha}"; // ignored? no: "key" alone is not a secret keyword`,
      `Fixed in ${sha} (password reset flow), see https://github.com/huynle/x/commit/${sha}`,
      `secret sauce: ${sha.slice(0, 7)}`,
    ].join('\n');
    expect(scanText(text)).toEqual([]);
  });
});

describe('scanHtml (strict CSP: no inline code in dist HTML)', () => {
  const html = (s) => scanHtml(s).map((f) => f.rule);
  it('passes external scripts, JSON-free markup and escaped code samples', () => {
    expect(
      html(
        '<script src="/js/site.js" defer></script><script type="module" src="/_astro/a.js"></script>' +
          '<link rel="stylesheet" href="/_astro/x.css"><a data-on="x" href="/onboarding=1">x</a>' +
          '<pre><code>&lt;p style=&quot;color:red&quot; onclick=&quot;x()&quot;&gt;&lt;script&gt;</code></pre>' +
          '<p>Set onload= in your config, or style= in templates.</p>',
      ),
    ).toEqual([]);
  });

  it.each([
    ['<script>alert(1)</script>', 'inline-script'],
    ['<script type="text/javascript">\n var a = 1;</script>', 'inline-script'],
    ['<SCRIPT >x()</SCRIPT>', 'inline-script'],
    ['<style>body{color:red}</style>', 'inline-style'],
    ['<style media="all">a{}</style>', 'inline-style'],
    ['<p style="color:red">x</p>', 'style-attr'],
    ["<div class=a STYLE='x'>", 'style-attr'],
    ['<img src=x onerror="alert(1)">', 'event-handler'],
    ['<a href="#"\n   onclick=go()>', 'event-handler'],
    ['<body onLoad="x()">', 'event-handler'],
  ])('flags %s as %s', (text, rule) => {
    expect(html(text)).toContain(rule);
  });

  it('stays linear on an unclosed tag', () => {
    const t0 = performance.now();
    scanHtml('<a ' + 'x '.repeat(100_000));
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe('scanHtml: parsed allowlist over whole built pages', () => {
  const page = (body, head = '') =>
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<link rel="stylesheet" href="/_astro/Base.x.css"><link rel="icon" href="/img/favicon.png">' + head +
    '<script src="/js/site.js"></script></head><body><header><svg viewBox="0 0 24 24"><path d="M1 1"></path></svg></header>' +
    '<main><article><div class="prose article__body">' + body + '</div></article></main></body></html>';
  const rules = (html) => [...new Set(scanHtml(html).map((f) => f.rule))].sort();

  it('passes the real layout: head meta/link, same-origin site.js, header SVG icons, data:image img, prose markup', () => {
    expect(
      rules(page('<p>Hi <a href="https://x.example">x</a> <a href="mailto:a@b">m</a> <a href="#t">t</a></p>' +
        '<img src="/_astro/a.webp" alt=""><img src="data:image/png;base64,iVBORw0KGgo=" alt="">' +
        '<pre class="astro-code"><code><span class="sk-ff79c6">&lt;script&gt;</span></code></pre>' +
        '<input type="checkbox" checked disabled>')),
    ).toEqual([]);
  });

  const chart = (inner, svgAttrs = '') =>
    page(`<figure class="flowchart"><svg class="flowchart__svg" role="img" aria-label="x" viewBox="0 0 9 9" width="9" height="9"${svgAttrs}>${inner}</svg></figure>`);

  it('passes a generated flowchart', () => {
    expect(rules(chart('<path class="fc-line" d="M0 0L1 1"/><rect class="fc-node" x="1" y="1" width="2" height="2" rx="8"/><text class="fc-text" x="1" y="1">A</text>'))).toEqual([]);
  });

  it.each([
    ['foreignObject', chart('<foreignObject><p>x</p></foreignObject>')],
    ['a link', chart('<a href="/x"><text>A</text></a>')],
    ['an extra attribute', chart('<rect x="1" filter="url(#x)"/>')],
    ['an id on the svg', chart('', ' id="x"')],
    ['a lookalike figure', page('<figure class="photo"><svg class="flowchart__svg"></svg></figure>')],
  ])('still flags a flowchart svg holding %s', (_name, html) => {
    expect(rules(html)).toContain('forbidden-element');
  });

  it.each([
    ['meta refresh in prose', page('<meta http-equiv="refresh" content="0;url=https://evil.example">'), 'meta-http-equiv'],
    ['meta refresh in head', page('', '<meta http-equiv="refresh" content="0;url=https://evil.example">'), 'meta-http-equiv'],
    ['base', page('<base href="https://evil.example/">'), 'forbidden-element'],
    ['form', page('<form action="https://evil.example"><input name="q"></form>'), 'forbidden-element'],
    ['iframe', page('<iframe src="https://evil.example"></iframe>'), 'forbidden-element'],
    ['object', page('<object data="x.swf"></object>'), 'forbidden-element'],
    ['embed', page('<embed src="x.swf">'), 'forbidden-element'],
    ['svg in prose', page('<svg><circle r="1"></circle></svg>'), 'forbidden-element'],
    ['math in prose', page('<math><mi>x</mi></math>'), 'forbidden-element'],
    ['link in body', page('<link rel="stylesheet" href="/x.css">'), 'forbidden-element'],
    ['external script', page('', '<script src="https://evil.example/x.js"></script>'), 'external-script'],
    ['protocol-relative script', page('', '<script src="//evil.example/x.js"></script>'), 'external-script'],
    ['inline script', page('<script>alert(1)</script>'), 'inline-script'],
    ['style element', page('<style>a{}</style>'), 'inline-style'],
    ['quoted > then onerror', page('<img src="a>b" onerror="alert(1)">'), 'event-handler'],
    ['entity/tab javascript:', page('<a href="jav&#x61;script:alert(1)">a</a><a href="java&#9;script:x">b</a>'), 'unsafe-url'],
    ['data: html link', page('<a href="data:text/html,x">a</a>'), 'unsafe-url'],
    ['data:image/svg img', page('<img src="data:image/svg+xml,x">'), 'unsafe-url'],
    ['attachment: url', page('<img src="attachment:att1">'), 'attachment-url'],
    ['style attr', page('<p style="color:red">x</p>'), 'style-attr'],
  ])('flags %s', (_name, html, rule) => {
    expect(rules(html)).toContain(rule);
  });
});

describe('scanPath', () => {
  it('flags output files whose path contains a draft slug', () => {
    expect(scanPath('posts/secret-plan/index.html', ['secret-plan']).map((f) => f.rule)).toEqual(['draft-slug']);
    expect(scanPath('posts/hello/index.html', ['secret-plan'])).toEqual([]);
  });
});

describe('draftSlugs', () => {
  it('returns slugs of sources whose frontmatter sets draft: true', () => {
    const sources = [
      { path: 'src/content/posts/a.md', content: '---\ntitle: A\ndraft: true\n---\nbody' },
      { path: 'src/content/posts/b.mdx', content: '---\ntitle: B\ndraft: false\n---\ndraft: true' },
      { path: 'src/content/posts/c.md', content: '---\ntitle: C\n---\n' },
      { path: 'src/content/posts/nested/d.md', content: "---\ndraft:   true # wip\n---\n" },
    ];
    expect(draftSlugs(sources)).toEqual(['a', 'nested/d']);
  });
});
