[Documentation](../README.md) / The story

# 2. Agents build it

One agent that analyses, codes and judges its own work agrees with itself too easily. So the work passes through several hands,
each with one job and a reason to say no.

```mermaid
flowchart LR
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  Plan["Planner"]:::agent --> Arch["Architect"]:::agent --> Code["Coder"]:::agent --> Verify["Verifier"]:::agent --> Sec["Security"]:::agent --> PR["Pull request"]:::machine
  Arch -.-> Plan
  Verify -.-> Code
  Sec -.-> Code
```

- The **planner** turns the request into a plan, with a test for every promise.
- The **architect** reads the plan before any code exists.
- The **coder** is the agent you talk to. It writes the failing tests first, then the code.
- The **verifier** runs what CI will run, starts the program and looks at it, and reviews the change with fresh eyes.
- **Security** reads it the way an attacker would.
- The **challenger** tries to prove a serious finding wrong, so that nobody repairs what is not broken.

They can be different models from different companies: let one write and another look for holes. Each one can be [changed or turned off](../guide/coding-agents.md#the-agent-team).

For the greeting, the planner writes down two promises: a Turkish browser is greeted in Turkish, and any other one still in
English. Each becomes the name of a test. The architect notices that the plan puts the choice of language into the view, and
moves it one ring further in, where rules live. Only then is code written: first the two tests, which fail, then the few
lines that make them pass.

The dotted lines are the interesting ones. Work goes back when it is not good enough, but not forever: the plan
at most twice, the code at most three times. After that the agents stop and report what they could not agree on.

## What stops a mistake on the way

While all this happens, hooks watch the machine. A commit that contains a key is refused. So is a command like a force push to `main`, and an
edit of a file the factory protects. A hook is a seat belt, not a prison: it catches slips, and CI looks again.

## What comes out

A pull request that can be decided on a phone. For the greeting it says, on top:

> **Assumed:** the language of the browser decides, and there is no switch on the page.
> **Changes:** visitors with a Turkish browser read "Merhaba Dünya". Everybody else sees what they saw before.
> **Hardest to undo:** nothing, it is only text.
> **Manual steps:** none.

A step only a person can take, such as a new secret or a DNS record, would be an open box there. The release waits for it.

---

[Previous: 1. A request comes in](request.md) · [All documents](../README.md) · [Next: 3. Machines check it](checks.md)
