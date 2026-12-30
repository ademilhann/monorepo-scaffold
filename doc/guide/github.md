[Documentation](../README.md) / Guides

# GitHub

`make init-doctor` does all of this under *GitHub* and *Finish*, and each step can run again at any time. It needs the [GitHub CLI](https://cli.github.com), signed in.
`make apply` does everything in it that needs no person at once, after one question.

## Secrets
It lists the ones your `factory.yml` needs, opens the page that makes each one, tries it out where that is possible, and sends it to GitHub over
standard input. What you type is never shown. Values you already have in `github.env` or `deploy.env` go without a question. [Secrets](../reference/secrets.md) lists them all.

## Who does what on GitHub
Two helpers act for the factory. The bot opens, so that you can approve. The token releases, after you did.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  Agent["Agent pushes<br/>a branch"]:::agent --> Bot["Release bot<br/>opens the pull request"]:::machine --> You(["You approve"]):::person --> Token["REPO_PAT<br/>merges and releases"]:::machine
```

## The token that releases
`REPO_PAT` pushes release branches and merges. The step *Release token* opens the page with everything filled in; you choose the repository. By hand: create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for this
repository only, with read and write for **Contents, Pull requests, Issues, Workflows** and **Actions**, from an account that may push.

## The release bot
GitHub does not let you approve your own pull request, and an agent on your machine pushes as you. So `open-agent-pr.yml` opens
the pull requests as a GitHub App. Without it everything works, but you release with **Merge** instead of **Approve**.

The step *Release bot* creates it: your browser shows the finished App, you press *Create* and *Install*, and the id, the key and the login
land where they belong. The key stays in `.<product>/release-bot.pem`, which git ignores, for the request portal.

By hand: [create a GitHub App](https://github.com/settings/apps/new) without a webhook, with read and write for *Contents*, *Pull requests* and
*Issues*, install it on this repository, generate a private key, and choose *I have a GitHub App already* in the same step.

## Rules of the default branch
Changes come through pull requests, with `tests-passed` and `arch-check-passed` green, and nobody forces or deletes the branch. An
administrator can still merge a pull request without them, which is logged. GitHub offers these rules for public repositories, and for
private ones on a paid plan. Release branches stay open to the token.

## Environment
Jobs that deploy use the `production` environment. Add required reviewers there for a second gate.

## Costs
What the agents cost is under [What it costs](coding-agents.md#what-it-costs).

Checks run only for the projects a pull request touches, and small jobs use the small runner in `ci.runners`. Change the
runners there, for example to your own.

---

[Previous: Business requests](business-requests.md) · [All documents](../README.md) · [Next: GitLab](gitlab.md)
