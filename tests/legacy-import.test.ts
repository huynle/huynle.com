import { describe, expect, it } from 'vitest';
import { IMPORT_TAG, linkAttachments, planLegacyPost, splitFrontMatter } from '../scripts/lib/legacy-import.ts';

const PROXMOX = `---
title: Setting up Proxmox on R720
date: '2022-06-05'
summary: Plan is to have server run Proxmox…
section: projs
draft: false
lastmod: '2023-08-31'
tags:
- nvme
- install
projectTopics:
- homelab
legacyPath: /projs/homelab/f-nyvam902.html
---

- Plan is to have server run Proxmox
![rack](../../../../assets/legacy/2022-05-24-06-24-04.webp "The rack")
![multi
line alt](../../../../assets/legacy/img-6425.webp)
![remote](https://i.imgur.com/x.png)
`;

const HELLO = `---
title: "Hello, new site"
date: 2026-10-20
summary: "huynle.com has been rebuilt."
tags: [meta, site]
---

This site has been rebuilt from scratch.
`;

describe('splitFrontMatter', () => {
  it('parses YAML front matter and returns the body after it', () => {
    const { data, body } = splitFrontMatter(HELLO);
    expect(data).toEqual({ title: 'Hello, new site', date: '2026-10-20', summary: 'huynle.com has been rebuilt.', tags: ['meta', 'site'] });
    expect(body).toBe('\nThis site has been rebuilt from scratch.\n');
  });

  it('rejects a file without front matter', () => {
    expect(() => splitFrontMatter('# no front matter\n')).toThrow(/front matter/);
  });
});

describe('planLegacyPost', () => {
  it('maps a project note to project writing with metadata.site and image placeholders', () => {
    const plan = planLegacyPost('src/content/posts/projs/homelab/f-nyvam902.md', PROXMOX);
    expect(plan.project).toBe('writing');
    expect(plan.type).toBe('walkthrough');
    expect(plan.status).toBe('active');
    expect(plan.title).toBe('Setting up Proxmox on R720');
    expect(plan.tags).toEqual(['public', 'site-post', IMPORT_TAG, 'projs', 'homelab']);
    expect(plan.metadata).toEqual({
      source: 'src/content/posts/projs/homelab/f-nyvam902.md',
      import: 'legacy-hugo-2026-12',
      site: {
        path: 'projs/homelab/f-nyvam902',
        section: 'projs',
        date: '2022-06-05',
        lastmod: '2023-08-31',
        summary: 'Plan is to have server run Proxmox…',
        tags: ['nvme', 'install'],
        projectTopics: ['homelab'],
        legacyPath: '/projs/homelab/f-nyvam902.html',
      },
    });
    expect(plan.images).toEqual(['2022-05-24-06-24-04.webp', 'img-6425.webp']);
    expect(plan.body).toBe(
      '- Plan is to have server run Proxmox\n' +
        '![rack](attachment:{{legacy:2022-05-24-06-24-04.webp}} "The rack")\n' +
        '![multi\nline alt](attachment:{{legacy:img-6425.webp}})\n' +
        '![remote](https://i.imgur.com/x.png)\n',
    );
  });

  it('maps wiki pages to project wiki with site-wiki', () => {
    const wiki = PROXMOX.replace('section: projs', 'section: wiki');
    const plan = planLegacyPost('src/content/posts/wiki/31bk9lkw.md', wiki);
    expect(plan.project).toBe('wiki');
    expect(plan.tags.slice(0, 3)).toEqual(['public', 'site-wiki', IMPORT_TAG]);
    expect(plan.metadata.site.path).toBe('wiki/31bk9lkw');
  });

  it('normalizes dates, keeps only known fields and defaults the section', () => {
    const plan = planLegacyPost('src/content/posts/hello-new-site.md', HELLO);
    expect(plan.metadata.site).toEqual({
      path: 'hello-new-site',
      section: 'posts',
      date: '2026-10-20',
      summary: 'huynle.com has been rebuilt.',
      tags: ['meta', 'site'],
    });
    expect(plan.tags).toEqual(['public', 'site-post', IMPORT_TAG, 'meta', 'site']);
  });

  it('keeps archived, categories, workshop and adventure topics; caps topic tags at three', () => {
    const text = `---
title: Moab
date: '2012-06-19'
summary: S
section: traveling
archived: true
categories:
- Learnings
workshopTopics: [3D Printers]
adventureTopics: [photography, hiking, Rocky Mountains, extra]
---
Body
`;
    const plan = planLegacyPost('src/content/posts/traveling/moab-utah.md', text);
    expect(plan.metadata.site).toMatchObject({ archived: true, categories: ['Learnings'], workshopTopics: ['3D Printers'] });
    expect(plan.tags).toEqual(['public', 'site-post', IMPORT_TAG, 'traveling', '3d-printers', 'photography']);
  });

  it('refuses drafts and unknown front matter keys', () => {
    expect(() => planLegacyPost('src/content/posts/x.md', HELLO.replace('tags:', 'draft: true\ntags:'))).toThrow(/draft/);
    expect(() => planLegacyPost('src/content/posts/x.md', HELLO.replace('tags:', 'cover: ./a.png\ntags:'))).toThrow(/cover/);
  });
});

describe('linkAttachments', () => {
  it('replaces image placeholders with attachment ids and fails on a missing id', () => {
    const body = '![a](attachment:{{legacy:x.webp}} "t")\n![b](attachment:{{legacy:y.png}})\n';
    expect(linkAttachments(body, new Map([['x.webp', 'att1'], ['y.png', 'att2']]))).toBe(
      '![a](attachment:att1 "t")\n![b](attachment:att2)\n',
    );
    expect(() => linkAttachments(body, new Map([['x.webp', 'att1']]))).toThrow(/y\.png/);
  });
});
