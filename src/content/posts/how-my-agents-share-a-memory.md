---
title: "How my agents share a memory"
date: 2027-01-02
summary: "AI agents forget everything between sessions. Here's how three small services give mine a memory, a front desk and a set of keys."
tags: ["agents","brain","hub","mcp"]
brainId: "ax3huyzi"
---

AI coding agents are good at the work and terrible at remembering it. Every session starts from zero. Ask about yesterday's decision and you get a polite guess.

I run a lot of agents, often several at once, so I built three services around that problem. Each one does a single job.

```flow
Me | ask, approve, change my mind
Hub | where I meet the agents
Agents | do the work
Gateway | decides what they may touch
Brain | remembers what happened
```

## Brain remembers

[Brain](/projects/brain/) is where agents write things down: a decision and the reasons behind it, a plan, a bug that will bite someone again. Entries link to each other, like notes in a good notebook.

The habit matters more than the software. Agents look in Brain before they change something, and save what they learned while they work. A new session can then read why something was built the way it was, including the options we turned down. That last part saves the most time, because agents love to suggest an idea you already rejected.

## Hub is the front desk

[Hub](/projects/hub-opencode-voice/) shows every agent session in one place. When an agent needs me, it doesn't just stop and wait in some terminal. It asks a question with a few options and says which one it recommends. I can answer from my phone.

I had assumed the agents would be the slow part. It was me. They were often waiting on questions where I then picked exactly what they had recommended, so the questions had to become quick to answer.

## The gateway holds the keys

Agents need access to real things: code, calendars, chat. I don't want to hand every agent every password. They connect to the [MCP gateway](/projects/mcp-gateway/) instead, which keeps the keys and checks each request. Some are allowed, some are blocked, and some wait until I say yes. Everything is logged.

## What I'd tell someone starting out

- **Write down the reasons, not just the results.** The code already shows what you did.
- **Keep one place that's true.** Two memories that disagree are worse than none.
- **Let the code win.** Notes go stale. When an entry and the code disagree, the entry gets fixed.
- **Make approving easy.** If saying yes takes effort, you'll be the bottleneck. I was.

This site is part of the same setup. Every page here is a Brain entry I marked as public.
