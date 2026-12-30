[Documentation](../README.md) / The story

# 3. Machines check it

The pull request is open, and it is nobody's turn. CI looks at what changed, decides which projects that touches, and runs only
those.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  PR["Pull request"]:::machine --> Check["CI checks"]:::machine --> Green{"Green?"}:::machine
  Green -- "yes" --> Ada(["Ada's turn"]):::person
  Green -- "no" --> Repair["Agent<br/>repairs it"]:::agent --> Check
```

A red check on the branch of an agent goes back to an agent, at most twice. If it is still red then, a comment explains what is
wrong, and a person takes over.

Ordinary tests answer the question *does it work?* The factory asks three more, because an agent can make tests green in ways a
person would not think of.

**Did the test fail before?** A test that also passes on the old code proves nothing. For every `fix`, CI runs the new test
against the code from before the fix and refuses the pull request when it is green there too.

**Did a test disappear?** Deleting a failing test is the shortest way to a green check. Every deleted, skipped or loosened test
is listed on top of the pull request, where it cannot be missed.

**How much could this hurt?** Files like sign-in, database migrations or the factory itself make a pull request `risk:high`. A
risky one also runs the slow tests before the merge, not after it.

Then the security agent reads the change once more and writes down what an attacker could do with it. It is an opinion, so it warns and does not block.

The greeting touches none of these. It gets `risk:low`, two new tests, and a short digest for Ada.

> [!TIP]
> Only branches of agents are repaired. On a branch of your own the agent explains the failure and leaves the code to you.

What counts as risky, how often an agent may try and which checks are required are lines in
[`factory.yml`](../reference/factory-yml.md#ci).<!-- only: host.github --> [Workflows](../reference/workflows.md) names the file behind each step.<!-- /only -->

---

[Previous: 2. Agents build it](build.md) · [All documents](../README.md) · [Next: 4. It goes out](release.md)
