[Documentation](../README.md) / Your part

# Coding agent

**You decide how it is built. You never decide whether it goes out.** This page is for people who want to know what an agent may do here,
and it is as true for Claude Code as for Codex and Cursor.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  Unclear{"Unclear?"}:::agent -- "for people" --> Ask(["Asks"]):::person --> Build
  Unclear -- "technical" --> Decide["Decides"]:::agent --> Build["Test,<br/>then code"]:::agent
  Build --> Hooks{"Hooks"}:::machine -- "fine" --> PR["Pull request"]:::machine
  Hooks -- "stopped" --> Build
```

## May, and may not

| It may | It may not |
|--------|------------|
| read the code and its history | commit a secret |
| decide placement, names and tests | decide what a change means for people |
| push branches that start with its own prefix | push the default or a release branch |
| repair its own red checks, a limited number of times | delete, skip or loosen a test to get green |
| write down a manual step | tick one |
| open a pull request | merge, approve or deploy it |

## Where the limits are

Not in good intentions. Hooks refuse the command, CI refuses the pull request, and the release refuses everything without an approver.
Instructions tell an agent what is expected; the machines make sure of it.

A new external service, dependency or secret is a question for an approver, not a decision. The
[decision rules](../agent-team/decision-rules.md) draw every line, and [Coding agents](../guide/coding-agents.md) shows how the rules reach
each tool.

---

[Previous: Colleague](colleague.md) · [All documents](../README.md) · [Next: Local development](../guide/local-development.md)
