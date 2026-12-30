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
  <a href="doc/start/tutorial.md"><b>Tutorial</b></a> ·
  <a href="https://ademilhann.github.io/sf-scaffold/">Website</a> ·
  <a href="doc/start/getting-started.md">Getting started</a> ·
  <a href="doc/README.md">Documentation</a>
</p>

<p align="center">
  <a href="https://github.com/ademilhann/sf-scaffold/actions/workflows/scaffold-ci.yml"><img src="https://github.com/ademilhann/sf-scaffold/actions/workflows/scaffold-ci.yml/badge.svg" alt="Scaffold CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
</p>

## Mina bakes bread

Her neighbours keep asking what is fresh today, so Mina wants a web page for her bakery. She cannot write programs. But she has heard that an AI
can, so she asks one.

It works. By the evening there is a page, and it even looks nice. On Tuesday she asks for prices, and the prices appear. On Wednesday she asks
for a small repair, and the page is gone. The AI says that everything is fine. Mina does not know what changed, what was there before,
or how to get it back.

The AI was not the problem. It writes code just as well as it did on Monday. What was missing is everything around it: somebody who asks
back, somebody who checks, somebody who notices, and a way back.

A software company has people for that. **This repository is that company, in a folder.**

## Monday, once more

Mina starts again, this time in the factory. She types four lines, once. The first brings the small programs the factory runs on:

```bash
brew install git make jq node     # on a Mac; the table below has the others
git clone --depth 1 https://github.com/ademilhann/sf-scaffold bakery
cd bakery && rm -rf .git && git init -b main
make panel
```

Her browser opens and asks what she wants to build. She picks **Suggest everything**, answers three questions, and says yes. The folder fills with
a page, a server and their tests, and with nothing she did not choose. She presses **Start your product**, and it runs.

![The panel: what is done, what is open, and a button for each step](doc/images/panel.png)

What a program can do alone is done for her: the building blocks, the labels, the settings of her repository. What needs her, like signing in, stands in a list,
and each line has a button that explains it and does it with her.

## Tuesday, the prices

She tells her AI what she wants, in her own words. This time it does not start to type.

1. **It asks.** *Do the prices change every day? Who writes them down?* One question now is cheaper than a repair later.
2. **It plans, then builds.** One agent writes a test that fails, then the code that makes it pass. Another one reads the result like a burglar would.
3. **Machines check it.** Was a test deleted to look good? Does the repair really repair? Is a password in there? They ask that every time, also on a Friday evening.
4. **Mina decides.** She gets one page: what changed, what the AI assumed, and what could go wrong. She presses **Approve**.

```mermaid
flowchart LR
  A([Mina asks]) --> B[Agents ask back,<br/>plan and build] --> C[Machines<br/>check] --> D([Mina approves]) --> E[It goes online,<br/>and is watched] --> F{Healthy?}
  F -- yes --> G([Live])
  F -- no --> H[The version from<br/>before comes back]
```

Nothing goes online without that press. No AI can do it for her.

## Wednesday, the repair

The repair breaks the page again. It happens in every company.

But now somebody is watching. The page stops answering, and before a customer notices, the version from yesterday is back. On Mina's desk
lies a note that says what happened, and next to it the test that was missing, so that the same mistake cannot come twice.

Mina reads it with a coffee. The bread is in the oven.

## Your turn

| You are | Start here |
|---|---|
| **curious, and not a developer** | the [tutorial](doc/start/tutorial.md): Mina's way, click by click, with every word explained |
| **a developer** | [getting started](doc/start/getting-started.md), then [your first change](doc/start/first-change.md) |
| **deciding for a team** | [what a software factory is](doc/start/software-factory.md), then [who does what](doc/README.md#your-part) |
| **looking something up** | the [documentation](doc/README.md), also [on the website](https://ademilhann.github.io/sf-scaffold/doc/index.html) with search |

### Before the first line

| Your computer | Type this first |
|---|---|
| **Mac** | `brew install git make jq node`, with [Homebrew](https://brew.sh) |
| **Ubuntu, Debian** | `sudo apt-get install git make jq`, and [Node.js](https://nodejs.org/en/download) 22.18 or newer |
| **Windows** | `winget install --exact --id Git.Git` in PowerShell, then open a new window. The first `.\make panel` offers the rest |

On Windows every command of this page starts with `.\make` instead of `make`, and [these four lines](doc/start/getting-started.md#2-get-your-own-copy) fetch the copy. WSL is not needed.

Nothing else has to be there. If one is missing or too old, `make init` and `make panel` say so before the first question and offer to install it.
Everything later, like the GitHub command `gh`, your AI tool or Docker, stands in the list of the panel, and only when your product needs it.

## The browser or the terminal, as you like

Everything the terminal can do, the panel can do too. Both use the same code and write the same files, so you can change over at any time.

| You want to | In the panel (`make panel`) | In the terminal |
|---|---|---|
| set everything up | *Overview*, **Start** and **Set up** | `make init`, `make init-doctor` |
| see it run | **Start your product** | `make dev` |
| add a part | **Add a project** | `make add-project` |
| change a rule | *Settings*: each one says what it does, what is possible and what is usual | `make settings`, or [`factory.yml`](doc/reference/factory-yml.md) |
| bring GitHub or GitLab in line | **Apply everything** | `make plan`, `make apply` |
| send your changes | **Send my changes** | `make send` |
| test, update, look at costs | *Commands*: one button each | `make help` |

The panel runs on your computer only, shows what will change before it writes, and never sends anything you did not ask for. [More about it](doc/start/getting-started.md#the-same-in-your-browser).

<img src="site/media/demo.gif" alt="The wizard in the terminal asks its questions, then make init-doctor turns one red line after another green" width="100%" />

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
| **AI** | an [assistant](doc/guide/ai-assistant.md) for your customers, and a [portal](doc/guide/business-requests.md) where colleagues ask for changes and agents build them. Both with Claude, OpenAI, Gemini or your own Ollama server, on Postgres, MySQL or SQLite |
| **Agents** | [Claude Code, Codex, Cursor, Gemini CLI](doc/guide/coding-agents.md), side by side: one writes, another looks for holes. A model for each agent, also from your own Ollama server, with a limit for the month. Easy work goes to a cheaper model, and a failure leaves a new test or rule behind |
| **Lives on** | [GitHub](doc/guide/github.md) or [GitLab](doc/guide/gitlab.md), on gitlab.com or your own server |
| **Runs on** | [Kubernetes, Railway, Coolify](doc/guide/deploy.md), several at once; [app stores](doc/guide/mobile.md) through Expo |
| **Rules** | all in one file, [`factory.yml`](doc/reference/factory-yml.md) |

You choose, and only what you choose comes in. Leave Cursor out, and there is no file, no document and no question about Cursor; choose it later, and
they arrive. Every technology is a [plugin](doc/reference/plugin-contract.md): one folder adds it, and taking the folder away removes it.
[Every default and what else there is](doc/reference/choices.md).

## Join in

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Support](SUPPORT.md) · [When something goes wrong](doc/guide/troubleshooting.md) · [MIT license](LICENSE)
