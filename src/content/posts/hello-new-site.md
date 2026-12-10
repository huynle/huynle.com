---
title: "Hello, new site"
date: 2026-10-20
lastmod: 2026-12-10
summary: "huynle.com has been rebuilt from scratch: a small static site, built from my notes system, for what I'm doing now, what I'm building, progress logs and occasional writing."
tags: ["meta","site"]
brainId: "q2jyltl0"
---

This site has been rebuilt from scratch. The old one was a Hugo theme served straight out of my notes folder; it
worked, but publishing anything had become enough friction that I stopped doing it.

The new version is deliberately small:

- **Now** is a short snapshot of what I'm focused on.
- **Projects** lists the hardware and software I'm building, with a status for each.
- **Log** is a running list of short progress updates as those projects move along.
- **Posts** and the **Wiki** are where longer writing and reference notes end up.

## How it works

Everything you read here (posts, wiki pages, project cards, progress updates and this page) lives in my own notes
system, Brain, which my AI agents and I share. Brain is the source of truth; the site is a static
[Astro](https://astro.build) build of the entries I explicitly mark as public.

Once an hour, a job exports those public entries, runs a safety check that refuses anything that looks private
(addresses, hostnames, credentials), rebuilds the site and runs the full test suite. If only content changed and every
check passes, it publishes on its own; anything else waits for my review.

```sh
npm run brain:export   # public Brain entries -> Markdown
npm run build          # static HTML in dist/
```

> Write where I already work, publish only what I mark public, and keep one revert to roll back.

More soon.
