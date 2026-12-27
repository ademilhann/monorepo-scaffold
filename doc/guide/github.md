# GitHub

`make factory-github` does all of this and can run again at any time. It needs the [GitHub CLI](https://cli.github.com), signed in.

## Secrets
It asks for the ones your `factory.yml` needs, without showing what you type, and sends them to GitHub over standard input.
Values you already have in `deploy.env` go without a question. [Secrets](../reference/secrets.md) lists them all.

## The token that releases
`REPO_PAT` pushes release branches and merges. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for this
repository only, with read and write for **Contents, Pull requests, Issues, Workflows** and **Actions**, from an account that may push.

## The release bot
GitHub does not let you approve your own pull request, and an agent on your machine pushes as you. So `open-agent-pr.yml` opens
the pull requests as a GitHub App. Without it everything works, but you release with **Merge** instead of **Approve**.

1. [Create a GitHub App](https://github.com/settings/apps/new), no webhook, with read and write for *Contents*, *Pull requests* and *Issues*.
2. Generate a private key, note the App id, and install the App on this repository.
3. `make factory-github` with `RELEASE_BOT_APP_ID` and the file for `RELEASE_BOT_PRIVATE_KEY`.
4. Write its login into `agents.bot_login` in `factory.yml`, then `make factory-sync`.

## Rules of the default branch
Changes come through pull requests, with `tests-passed` and `arch-check-passed` green, and nobody forces or deletes the branch. An
administrator can still merge a pull request without them, which is logged. GitHub offers these rules for public repositories, and for
private ones on a paid plan. Release branches stay open to the token.

## Environment
Jobs that deploy use the `production` environment. Add required reviewers there for a second gate.

## Costs
Checks run only for the projects a pull request touches, and small jobs use the small runner in `ci.runners`. Change the
runners there, for example to your own.
