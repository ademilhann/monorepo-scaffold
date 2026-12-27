# Monorepo Scaffold

**Start your product with its software factory already running.** Answer a few questions, get a monorepo where coding agents do the work,
checks hold them to your rules, and nothing goes live until you approve.

[![Scaffold CI](https://github.com/ademilhann/monorepo-scaffold/actions/workflows/scaffold-ci.yml/badge.svg)](https://github.com/ademilhann/monorepo-scaffold/actions/workflows/scaffold-ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

```bash
git clone --depth 1 https://github.com/ademilhann/monorepo-scaffold my-product
cd my-product && rm -rf .git && git init -b main
make init     # asks, explains, creates, connects; stop and go on whenever you like
make dev      # every project says Hello World
```

Or press **Use this template** on GitHub. [Getting started](doc/start/getting-started.md) has every step.

## How it works

```mermaid
flowchart LR
  A([You ask]) --> B[Agents analyse, plan,<br/>build and verify] --> C[Pull request<br/>with risk and assumptions] --> D([You approve]) --> E[Release, watch] --> F{Healthy?}
  F -- yes --> G([Live])
  F -- no --> H[Rolled back]
```

`make init-doctor` shows what is set up in green and what is missing in red. Choose a red line and it sets that up with you:

![The list of make init-doctor](doc/images/init-doctor.png)

After that you do two things: say what is needed, and decide whether it goes out. [What a software factory is](doc/start/software-factory.md).

## What you get

| | |
|---|---|
| **Projects** | APIs in Kotlin, Go, Node.js or Python; a React UI with a shared kernel and any number of apps; an Expo mobile app on the same kernel; an AI assistant; a portal where colleagues ask for changes in a chat and agents open the pull request; or your own stack |
| **Architecture** | The same rings everywhere, checked by the build. One sample slice through all of them, and almost no dependencies |
| **Coding agents** | Claude Code, Codex and Cursor, in any combination: a team of roles, 15 skills, guards against secrets and dangerous commands, and Superpowers |
| **Pull requests** | Only the affected projects are tested. Risk label, proof that a fix has a failing test, a list of loosened tests, repairs by the agent |
| **Release** | Approve, and it merges, versions, builds, scans, deploys, watches, and rolls back on its own |
| **Deploy** | Kubernetes, Railway and Coolify, several at once. Mobile through Expo, over the air or to the stores |
| **Set-up** | One wizard for everything: tools, GitHub, tokens, the release bot, clusters and services, Expo, the first push. Every question explains itself, and it goes on where you stopped |
| **One file** | [`factory.yml`](factory.yml) holds every rule: branches, checks, risk, limits, targets |

## What you need

`git`, `make`, `jq` and Node.js 22.18+, plus the tool of the stacks you pick. macOS, Linux, or Windows with WSL. `make doctor` checks it.
A database, sign-in and a component library are yours to choose; the scaffold brings none. Only the request portal needs Postgres.

## Documentation

[Documentation](doc/README.md) · [factory.yml reference](doc/reference/factory-yml.md) · [Deploy](doc/guide/deploy.md) ·
[Coding agents](doc/guide/coding-agents.md) · [When something goes wrong](doc/guide/troubleshooting.md)

## Contributing

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Support](SUPPORT.md) · [MIT license](LICENSE)
