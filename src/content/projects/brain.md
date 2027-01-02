---
title: "Brain"
status: active
summary: "Brain is the long-term memory I share with my AI agents. It holds our notes, plans, decisions and tasks, and it keeps the clock for anything that should happen later."
links: []
updated: 2027-01-02
brainId: "aiw9q8j0"
---

Agents save what they learn as typed entries (decisions, plans, quirks, reports) that link to each other, so a later session can pick up where the last one stopped. Entries are searchable and can carry attachments such as screenshots and PDFs.

```flow
An agent learns something | a decision, a quirk, a plan
Brain keeps it | typed, linked, searchable
A later session asks | before it changes anything
The work continues | no explaining it twice
```

Brain also tracks tasks with dependencies and groups them into features. It deliberately doesn't run the work itself: when a task is ready it goes to Hub, which starts an agent once I approve. Schedules and reminders work the same way.

It's a multi-tenant Go service on PostgreSQL, with a REST API, an interface for agents (MCP), and Go and TypeScript clients. This website is built from the Brain entries I mark as public.
