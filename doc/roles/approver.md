[Documentation](../README.md) / Your part

# Approver

**You are the only one who can say yes.** Everything before you prepares that decision, and everything after you carries it out.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  Read(["Read the top of<br/>the pull request"]):::person --> Right{"Is it right?"}:::person
  Right -- "no" --> Say(["Request changes"]):::person --> Agent["The agent corrects it<br/>on the same branch"]:::agent --> Read
  Right -- "yes" --> Approve(["Approve"]):::person --> Release["Released, watched,<br/>reported to you"]:::good
```

## Two minutes, four things

1. **Assumed.** What the agent decided without asking. A wrong assumption is the most common reason to say no.
2. **Risk.** `risk:high` means sign-in, data or the factory itself is touched. Take more than two minutes.
3. **Weakened tests.** Any test that was deleted, skipped or loosened is listed. There should be a reason you agree with.
4. **Manual steps.** What only you can do. Do it, then tick the box; the release waits for each one.

Read the code when the risk asks for it, or when you are curious. The checks have read all of it.

## When it is not right

Write what is wrong as you would to a colleague and choose **Request changes**, or mention the agent in a comment. It answers on the same
branch, and the pull request comes back to you.

## After you press

You can leave. A comment tells you how it ended. If the gate refused, it says what is missing; fix that and approve again. If the
release was taken back, [When it breaks](../story/recovery.md) says what waits for you.

> [!TIP]
> Your own pull request cannot be approved by you. **Merge** does the same.

---

[Previous: Developer](developer.md) · [All documents](../README.md) · [Next: Colleague](colleague.md)
