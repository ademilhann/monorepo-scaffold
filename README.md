<h1 align="center">SF Scaffold</h1>

<p align="center">
  <a href="https://ademilhann.github.io/sf-scaffold/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="site/images/banner-night.png" />
      <img src="site/images/banner-day.png" alt="Agents write the code. You press Approve." width="100%" />
    </picture>
  </a>
</p>

<p align="center">
  <b>Start your product with its software factory (SF) already running.</b><br />
  Coding agents build, checks hold them to your rules, and nothing goes live without you.
</p>

<p align="center">
  <a href="https://ademilhann.github.io/sf-scaffold/">Website</a> ·
  <a href="doc/start/getting-started.md">Getting started</a> ·
  <a href="doc/story/request.md">The story</a> ·
  <a href="doc/README.md">Documentation</a>
</p>

<p align="center">
  <a href="https://github.com/ademilhann/sf-scaffold/actions/workflows/scaffold-ci.yml"><img src="https://github.com/ademilhann/sf-scaffold/actions/workflows/scaffold-ci.yml/badge.svg" alt="Scaffold CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
</p>

## Two minutes to a running product

```bash
git clone --depth 1 https://github.com/ademilhann/sf-scaffold my-product
cd my-product && rm -rf .git && git init -b main
make init     # asks, explains, creates, connects; stop and go on whenever you like
make dev      # every project says Hello World
```

Or press **Use this template** on top of this page. Later, `make init-apply` [sets up GitHub in one go](doc/start/getting-started.md#all-of-github-at-once), and `make factory-update` [brings in a newer scaffold](doc/guide/update.md) and keeps your own changes.

<img src="site/media/demo.gif" alt="The wizard asks its questions, then make init-doctor turns one red line after another green" width="100%" />

## Where do you want to go?

The [documentation](doc/README.md) reads like a short book: one sentence, *"greet people in Turkish"*, on its way from an idea to a live
product. Open it [on the website](https://ademilhann.github.io/sf-scaffold/doc/index.html) with search and larger diagrams, or right here.

| | |
|---|---|
| **Understand it** | [What a software factory is](doc/start/software-factory.md), 2 minutes, then the story in five chapters: [ask](doc/story/request.md), [build](doc/story/build.md), [check](doc/story/checks.md), [release](doc/story/release.md), [recover](doc/story/recovery.md) |
| **Start it** | [Getting started](doc/start/getting-started.md), then [your first change](doc/start/first-change.md) |
| **Know your part** | [Owner](doc/roles/owner.md), [developer](doc/roles/developer.md), [approver](doc/roles/approver.md), [colleague](doc/roles/colleague.md), [coding agent](doc/roles/coding-agent.md) |
| **Run it** | [Deploy](doc/guide/deploy.md), [release](doc/guide/release.md), [mobile](doc/guide/mobile.md), [when something goes wrong](doc/guide/troubleshooting.md) |
| **Look it up** | [factory.yml](doc/reference/factory-yml.md), [secrets](doc/reference/secrets.md), [workflows](doc/reference/workflows.md), or [every step on one map](doc/story/whole-picture.md) |

## The agent is the same. What catches its mistakes is not.

| When it | On its own | In the factory |
|---|---|---|
| **misreads your request** | you find out in the diff | it asks its business questions first, and lists what it assumed on top of the pull request |
| **deletes a failing test** | everything looks green | deleted, skipped and loosened tests are listed where you cannot miss them |
| **fixes the wrong thing** | the bug comes back | a fix has to bring a test that fails on the old code |
| **commits a key** | it is in the history | a hook stops the commit, and CI looks again |
| **breaks production** | you notice, and you undo it | the release notices, takes every app back and opens the revert |

```mermaid
flowchart LR
  A([You ask]) --> B[Agents plan, build<br/>and verify] --> C[Pull request<br/>risk, assumptions] --> D([You approve]) --> E[Release, watch] --> F{Healthy?}
  F -- yes --> G([Live])
  F -- no --> H[Rolled back]
```

## Everything you pick already runs

<p align="center">
  <img src="site/images/web.jpg" alt="The web app: Hello World above a blue planet and a rising sun" height="260" />
  <img src="site/images/mobile.jpg" alt="The mobile app" height="260" />
  <img src="site/images/chat.jpg" alt="The assistant answering in a chat" height="260" />
</p>

| | |
|---|---|
| **APIs** | Kotlin, Go, Node.js, Python |
| **Apps** | any number of React apps and an Expo mobile app on one shared kernel |
| **AI** | an [assistant](doc/guide/ai-assistant.md) for your customers, and a [portal](doc/guide/business-requests.md) where colleagues ask for changes and agents build them |
| **Agents** | [Claude Code, Codex, Cursor](doc/guide/coding-agents.md), in any combination |
| **Runs on** | [Kubernetes, Railway, Coolify](doc/guide/deploy.md), several at once; [app stores](doc/guide/mobile.md) through Expo |
| **Rules** | all in one file, [`factory.yml`](doc/reference/factory-yml.md) |

Each project starts with its architecture, tests, image and pipeline in place, and almost no dependencies.

## What you need

`git`, `make`, `jq` and Node.js 22.18+, plus the tools of the stacks you pick, on macOS, Linux or WSL. `make doctor` checks it.
A database, sign-in and a component library are yours to choose; only the request portal needs Postgres.

## Join in

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Support](SUPPORT.md) · [When something goes wrong](doc/guide/troubleshooting.md) · [MIT license](LICENSE)
