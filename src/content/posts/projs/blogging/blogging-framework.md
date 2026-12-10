---
title: "Blogging Framework"
date: 2023-01-31
summary: "Hugo track by version, not the latest - install by using precompiled binary from github to specific version - allow to see problems before the whole thing gets published - ZK to help…"
section: projs
archived: true
legacyPath: "/projs/blogging/blogging-framework.html"
brainId: "d4uydcym"
---

- Hugo track by version, not the latest
  - install by using precompiled binary from github to specific version
    - allow to see problems before the whole thing gets published
- ZK to help create content pages and have LSP running to navigate

  - allow linking to other files very quickly
  - install using linux brew, this keeps the dependecies clean

- Publishing

  - Dropbox->synced with Qnap
  - Proxmox->Docker deicated VM->build custom image using Dockerfile with version specified (keeps versioning issues
    down to a min)
    - Docker container builds the static site on an cronjob from a mounted content volume, that writes to a folder on QNAP
  - Qnap have automatic one-way sync with Google cloud storage
    - daily job at 3:00AM
  - Google cloud storage then serves the webpage statically

- Using Digital Ocean to route huynle.com to google cloud bucket with index.html being the entry point
