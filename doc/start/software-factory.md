# What a software factory is

A coding agent writes code fast. What decides whether that helps is everything around it: is the request clear, does
the code fit, is it tested, is it safe to release, and what happens when it was not. In a software factory those
questions have a machine, and people keep two jobs: **say what is needed** and **decide whether it goes out**.

```mermaid
flowchart LR
  Request([You: a request]) --> Analyse[Analyse<br/>asks only business questions]
  Analyse --> Plan[Plan<br/>and its technical review]
  Plan --> Build[Build<br/>test first]
  Build --> Verify[Verify<br/>checks and review]
  Verify --> PR[Pull request<br/>summary, risk, manual steps]
  PR --> Approve([You: Approve])
  Approve --> Release[Merge, build, deploy]
  Release --> Watch{Does it answer?}
  Watch -- yes --> Done([Live])
  Watch -- no --> Back[Roll everything back<br/>lock, and open the revert]
```

## What makes it safe

- **Rules are checked, not remembered.** Each project fails its build when a dependency points the wrong way. A fix must
  bring a test that fails on the old code. A deleted or loosened test shows up on top of the pull request.
- **Risk is visible.** The changed paths decide whether a pull request is `risk:high`, and a risky one runs more tests
  before the merge.
- **One gate, and it is yours.** Nothing merges or deploys without an approver. The gate fails closed: a check that never
  ran counts as missing.
- **The way back is automatic.** A release that does not answer is taken back as a whole and further releases of the same
  apps wait until someone looked.
- **Agents cannot change the rules that hold them.** Repairs in CI may not touch the factory, the workflows or the hooks.

## What it is not

It does not replace knowing what to build, and it does not make a wrong request right. It pays off from the first
project on, but you still read what you approve.
