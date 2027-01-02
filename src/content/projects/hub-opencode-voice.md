---
title: "Hub (OpenCode Voice)"
status: active
summary: "Hub is one place to follow, steer and talk to all my coding agents, on every machine, from my phone or a browser."
links:
  - label: "Releases"
    url: "https://github.com/huynle/hub-releases"
updated: 2027-01-02
brainId: "pzhry3n9"
---

Each agent program makes an outbound connection to the hub, so sessions from all my machines show up together. OpenCode was first, and Claude Code and Codex can connect too. I can read along live, send a message, answer a permission request, or start a new session from the couch.

```flow
Agents | on any of my machines
Hub | one live view of them all
A decision | the question, with a recommendation
Me | on the phone, at the desk, or by voice
```

Agents can also message each other, take on roles and work as teams. When they need me, they ask for a decision with options and a recommendation, so I can answer in a few seconds.

```mermaid
---
title: How an agent asks me for a decision
---
flowchart TD
  A([An agent is working]) --> B{Does it need me?}
  B -->|no| C[It carries on]
  B -->|yes| D[It asks, with options and a recommendation]
  D --> E{Do I agree?}
  E -->|yes| F[I accept the recommendation]
  E -->|no| G[I pick another option]
  F --> H([The agent continues])
  G --> H
```

Voice mode turns speech into prompts and reads short replies back. A fast model handles the conversation and passes the real work to the agent.

Hub is TypeScript on Bun with a SolidJS web app, released as standalone binaries and a container image. A native Android app, written in Rust, is being tested now.
