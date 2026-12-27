[Documentation](../README.md) / Your part

# Colleague

**You know what is wrong with the product, and you should not need a developer to say so.** This page is for people who use the request
portal. It exists when the owner added the [Business requests](../guide/business-requests.md) project.

Maya answers the customers of Corner Shop. Twice a day somebody asks whether an order has left. She opens the portal and writes:

> People keep asking me if their order was sent. Can they see that themselves?

```mermaid
sequenceDiagram
  participant M as Maya
  participant A as Agents
  participant V as Ada

  M->>A: What should be different, in her own words
  A-->>M: One question at a time, until it is clear
  M->>A: Approves the summary
  A-->>M: Pictures of before and after
  M->>V: Approves the result
  V-->>M: Presses Approve. Your change is live
```

## What to expect

- **It may already be there.** The agent reads the product first. When it can do what you ask, it shows you where, and you are done in
  a minute.
- **The questions are about your work.** Who should see it, and what should happen when there is no order. Never about code.
- **You see it before anybody else.** Pictures of before and after come back to you. Not quite right? Say so, and you get new ones.
- **Someone still looks.** After your approval, an approver decides whether it goes out. You hear when it is live.

## A good request

Say what happens today, what you would like instead, and how often it matters. A photo of the screen helps more than a long
description. A solution is welcome, but the problem is what counts.

---

[Previous: Approver](approver.md) · [All documents](../README.md) · [Next: Coding agent](coding-agent.md)
