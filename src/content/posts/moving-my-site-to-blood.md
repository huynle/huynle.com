---
title: "Moving my site to Blood"
date: 2027-01-02
summary: "Why I rebuilt a site that already worked, what broke on the way, and why the result is still just static pages."
tags: ["blood","site","homelab"]
brainId: "j1etpk0k"
---

This site already worked. I rebuilt it anyway, because I wanted to try [Blood](https://blood-lang.org), a young programming language, on something real. A personal site is a good place for that: real pages and real readers, but nobody gets hurt if it goes wrong.

## What changed

The old build used Astro. The new one is a small program written in Blood on top of [blood-web](https://github.com/anomalyco/blood-web). It reads my Markdown and writes plain HTML files.

```flow
Brain | entries I mark as public
Export | with a privacy check
Blood | Markdown in, HTML out
nginx | hands out the files
```

Only the third step changed. Blood has its own web server, but it's still young, so I kept nginx in front of the public. The language can be experimental as long as its output is boring.

## What broke

**The compiler wouldn't start.** Everything passed on my laptop, then every check failed on my home server. The message was short: `CPU ISA level is lower than required`. Blood's Linux compiler expects a newer kind of processor than my old server has. The finished site doesn't care, since it's only files, so I moved the building to GitHub's machines and left the serving at home.

**A folder that didn't exist.** On a fresh machine, the install step failed because the folder it wanted to move into wasn't there. My own machines had always had it.

**Small differences.** Web addresses typed as plain text are no longer links, and every page shares one preview image instead of getting its own. I decided I could live with both.

## How I knew it was safe

Before switching, I compared the two builds page by page and made sure no address had gone missing. The existing checks stayed in place: one looks for anything private, another follows every internal link, and a set of tests tries to sneak unsafe HTML through the Markdown.

That's the part I'd repeat. The checks looked at the finished pages and didn't care which tool made them, so I could swap the whole engine and still trust the answer.

## Was it worth it?

For the site alone, probably not. Astro was fine. But I learned more about Blood from one real project than I would have from a week of examples, and the site got a wider layout and a few paper airplanes out of it.
