---
title: "Hub (OpenCode Voice)"
status: active
summary: "Hub is one place my coding-agent harnesses connect to, starting with OpenCode. From my phone I can follow sessions, approve permissions and talk to the agents by voice."
links:
  - label: "Releases"
    url: "https://github.com/huynle/hub-releases"
updated: 2026-12-08
brainId: "pzhry3n9"
---

Each OpenCode process loads a small plugin that connects out to the hub, so sessions from any of my machines show up together. The phone web app shows a live timeline of each session, including subagents, sends push notifications when work finishes or needs a decision, and lets me answer permission prompts.

Voice mode turns speech into prompts and reads short replies back. A fast model handles the conversation and hands bigger jobs to a stronger model running as background subagents.

It's TypeScript on Bun with a SolidJS web app, released as standalone binaries and a container image. Next up is a native Android companion so voice and session control keep working smoothly on the go.
