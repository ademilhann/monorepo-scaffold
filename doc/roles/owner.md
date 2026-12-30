[Documentation](../README.md) / Your part

# Owner

**You decide the rules, and then you leave.** Setting the factory up is a morning of answering questions. After that you come
back only when a rule should change.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  Init(["make init<br/>answer the questions"]):::person --> Doctor["make init-doctor<br/>shows what is missing"]:::machine
  Doctor -- "red" --> Pick(["Pick a line,<br/>do it together"]):::person --> Doctor
  Doctor -- "all green" --> Runs["The factory runs"]:::good
```

## The first morning

`make init` asks for names, places and projects, and creates everything from the answers. `make init-doctor` then looks at your
machine, at GitHub and at your cluster, and lists what is still missing in red. Choose a line and it does that step with you. You
can stop at any point; it goes on where you were. To set up everything on GitHub that needs no decision at once, run `make apply`. [Getting started](../start/getting-started.md) walks through it.

## Later

Everything you may want to change is in one file. Edit [`factory.yml`](../reference/factory-yml.md), run `make factory-sync`, and
send both through a pull request like any other change. The files that people edit most often:

- who may approve: `repository.approvers`
- what counts as risky: `ci.risk`
- who is on the team of agents, with which model: `agents.roles`, `agents.jobs`
- what the agents may cost in a month: `agents.monthly_usd`
- one more project: `make add-project` asks and writes it for you

A newer scaffold comes in with `make factory-update`, on a branch and without losing your changes: [Update from the scaffold](../guide/update.md).

## What you never have to do

Write a workflow, copy one between projects, or explain the rules to each agent. They are generated from that one file for every
tool you use.

---

[Previous: The whole picture](../story/whole-picture.md) · [All documents](../README.md) · [Next: Developer](developer.md)
