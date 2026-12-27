[Documentation](../README.md) / The story

# 1. A request comes in

Ben's sentence is short, and it hides a question. The agent reads the code of the shop first, finds the place that says
hello, and answers with everything it needs to know in one message:

> **Which visitors should see Turkish?** I would follow the language of the browser, and stay with English for every
> language we do not have.
>
> Say "ok" to go with that.

Ben says ok. That was his part of the work.

## Three doors, one way

Not everybody sits in front of an agent. A request can come in through three doors, and behind each of them the same thing
happens: somebody makes sure it is understood before anything is built.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  Dev(["Ben asks the agent<br/>on his machine"]):::person --> Clear["The agent reads the code,<br/>then asks only about<br/>people and outcomes"]:::agent
  Issue(["Ada labels an issue<br/>agent-ready"]):::person --> Clear
  Maya(["Maya from support<br/>writes in the portal"]):::person --> Clear
  Clear --> Go["A clear request"]:::good
```

| Door | Good for | How |
|------|----------|-----|
| The agent on your machine | work you want to follow | [Developer](../roles/developer.md) |
| An issue with the label `agent-ready` | work that can wait until you are back | [Your first change](../start/first-change.md) |
| The request portal | colleagues who never see code | [Business requests](../guide/business-requests.md) |

## Why it asks so little

An agent that asks about everything is as tiring as one that asks nothing is dangerous. So the line is drawn once, for all of
them: **what changes for people is a question, how it is built is not.** Technical decisions are taken by the agent and written
down as assumptions, where the approver will see them. The [decision rules](../agent-team/decision-rules.md) hold the full list.

---

[Previous: Your first change](../start/first-change.md) · [All documents](../README.md) · [Next: 2. Agents build it](build.md)
