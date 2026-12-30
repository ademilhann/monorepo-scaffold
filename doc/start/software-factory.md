[Documentation](../README.md) / Start

# What a software factory is

It is Monday, nine o'clock. Ben works on Corner Shop, a small online store, and writes one sentence to his coding agent:

> Greet people in Turkish when their browser asks for Turkish.

Before lunch the greeting is live. Ben answered one question. Ada, who owns the shop, read half a page and pressed **Approve**.
Nobody opened a terminal to deploy, and nobody had to hope.

The agent did not make that possible on its own; it writes code just as fast in any other repository. What made it possible is
everything around it. Was the request clear? Does the code fit? Is it tested? Is it safe to release, and what happens if
it was not? In a software factory each of those questions has a machine, and people keep two jobs: **say what is needed**
and **decide whether it goes out**.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  A(["Ask"]):::person --> B["Build"]:::agent --> C["Check"]:::machine --> D(["Approve"]):::person --> E["Release<br/>and watch"]:::machine
```

Yellow is a person, purple a coding agent, blue a machine that follows fixed rules. Those colours mean the same in every
diagram of this documentation. Green is a good end, red a bad one.

## Follow the sentence

The way from that sentence to the live shop is told in five short chapters. Each one ends where the next begins.

1. [A request comes in](../story/request.md). Ben asks, and the agent asks back.
2. [Agents build it](../story/build.md). A plan, a failing test, then the code.
3. [Machines check it](../story/checks.md). What a review would miss on a Friday.
4. [It goes out](../story/release.md). One press, and no one has to stay.
5. [When it breaks](../story/recovery.md). The shop goes back before a customer calls.

Would you rather see it all at once? [The whole picture](../story/whole-picture.md) has every step on one map.

## What makes it safe

- **Rules are checked, not remembered.** A dependency that points the wrong way fails the build. A fix without a test that
  fails on the old code does too.
- **Risk is visible.** The changed files decide whether a pull request is `risk:high`, and a risky one runs more tests.
- **One gate, and it is yours.** Nothing merges or deploys without an approver. A check that never ran counts as missing.
- **The way back is automatic.** A release that does not answer is taken back as a whole.
- **Agents cannot change the rules that hold them.** A repair in CI may not touch the factory, the workflows or the hooks.

> [!NOTE]
> A factory does not know what is worth building, and it does not make a wrong request right. You still read what you approve.

## Find your part

[Owner](../roles/owner.md), [developer](../roles/developer.md), [approver](../roles/approver.md)<!-- only: stack.requests -->, [colleague](../roles/colleague.md)<!-- /only --> and
[coding agent](../roles/coding-agent.md) each have a page of their own. In a small team
one person is the first three.

---

[All documents](../README.md) · [Next: Tutorial: a bakery goes online](tutorial.md)
