---
title: "Homelab + huynle.com"
status: active
summary: "My homelab runs a k3s cluster managed by Flux, so every app ships the same way. This site is one of those apps, and its project cards are written in Brain."
links:
  - label: "Site source"
    url: "https://github.com/huynle/huynle.com"
  - label: "blood-web"
    url: "https://github.com/anomalyco/blood-web"
updated: 2027-01-02
brainId: "p3ye2pq3"
---

A single Proxmox server hosts the virtual machines. Since October 2026 most services run on a single-node k3s cluster, and Flux keeps the cluster in sync with a Git repository, with secrets encrypted in the repo. That move replaced a set of hand-deployed Docker Compose apps.

The paved road for an app: a shared GitHub Actions workflow builds an immutable image, Flux picks up the new version, and the release is checked end to end. Backups are layered: VM snapshots, app-level database and file exports, and ZFS snapshots on a NAS, with a restore drill.

The site itself is a set of static pages, built with blood-web, a site builder written in the Blood language. It moved there from Astro in January 2027. Every hour a job reads the Brain entries I've marked public, checks them for anything private, and opens a pull request if something changed. Once the checks pass, the change is merged and published automatically.

```mermaid
---
title: How a Brain entry becomes a page
---
flowchart TD
  A([A Brain entry]) --> B{Marked public?}
  B -->|no| C[Stays in Brain]
  B -->|yes| D{Anything private in it?}
  D -->|no| F{Has it changed?}
  D -->|yes| E[Held back]
  F -->|no| G[Nothing to do]
  F -->|yes| H[Pull request]
  H --> I{Do the checks pass?}
  I -->|yes| K([Merged and published])
  I -->|no| J[Not published]
```
