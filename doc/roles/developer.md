[Documentation](../README.md) / Your part

# Developer

**You decide what is built, and you answer the questions only a person can.** How much of the rest you do yourself is up to you.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  Agent(["With an agent<br/>on your machine"]):::person --> PR["Pull request"]:::machine
  Hand(["By hand"]):::person --> PR
  Issue(["Through an issue<br/>while you are away"]):::person --> PR
  PR --> Green{"Green?"}:::machine
  Green -- "yes" --> Wait["The approver's turn"]:::good
  Green -- "no" --> Fix["The agent repairs its own branch,<br/>you repair yours"]:::agent --> Green
```

**With an agent.** Say what you want and mention the `agent-team` skill. You get all questions in one message; answer them, or say ok to
what it recommends. Then do something else.

**By hand.** Make a branch like `feat/search`, write the test first, and run `make <project>-before-commit` before you push. The same
rules hold for you and for the agent, and the same checks look at both.

**Through an issue.** Describe the outcome and choose the project. When an approver adds the label `agent-ready`, an agent builds it
in CI and opens the pull request.

## Good requests are about outcomes

| Instead of | Write |
|------------|-------|
| "Add a `lang` parameter to the greeting endpoint" | "Greet people in Turkish when their browser asks for Turkish" |
| "Fix the null pointer in the order list" | "The order list stays empty for customers without an address" |

The first kind asks for a change, the second for a result. An agent can check whether a result is there.

---

[Previous: Owner](owner.md) · [All documents](../README.md) · [Next: Approver](approver.md)
