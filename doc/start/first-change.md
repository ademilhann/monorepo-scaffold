[Documentation](../README.md) / Start

# Your first change

The best way to trust the factory is to send something small and harmless through all of it. Take the greeting. By the end you will have
seen every part of [the story](../story/request.md) once, with your own product.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  Ask(["Ask"]):::person --> PR["Pull request"]:::machine --> Review(["Review"]):::person --> Approve(["Approve"]):::person --> Live["Live"]:::good
```

## Ask the agent on your machine

Open the repository in your coding agent and say what you want:

> Use the agent-team skill: greet people in Turkish when the browser asks for Turkish.

It asks its business questions in one message, writes a spec and a plan under `doc/superpowers/`, writes the tests and the
code, runs the checks and opens a pull request.

## Or let CI do it

Create an issue, choose the project, and give it the `agent-ready` label. `agent.yml` picks it up when an approver set the
label. On a pull request, mention the agent in a comment or request changes, and it continues on the same branch. <!-- only: host.gitlab -->This way is for GitHub; on GitLab ask the agent on your machine.<!-- /only -->

## Review it

Read the top of the pull request: what it does, what it **assumed**, what the risk is, which tests it deleted or loosened, and the
`## Manual steps`. Do those steps and tick them. Wrong assumption? **Request changes**.

## Release it

**Approve**. The release merges, bumps the version, builds, scans, deploys, watches and comments the result. <!-- only: host.github -->If the pull
request is your own, GitHub does not let you approve it: press **Merge** instead, the same gate and release run.<!-- /only -->

---

[Previous: Getting started](getting-started.md) · [All documents](../README.md) · [Next: 1. A request comes in](../story/request.md)
