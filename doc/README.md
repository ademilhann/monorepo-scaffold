# Documentation

New here? Read [What a software factory is](start/software-factory.md). It takes two minutes and follows one sentence from an idea to a
live product.

## Where do you want to go?

| You want to | Go to |
|-------------|-------|
| understand the idea | [What a software factory is](start/software-factory.md), then [the story](story/request.md) |
| have it running today | [Getting started](start/getting-started.md) |
| make a change | [Your first change](start/first-change.md) |
| know what is expected of you | [Owner](roles/owner.md), [Developer](roles/developer.md), [Approver](roles/approver.md), [Colleague](roles/colleague.md) |
| put it online | [Deploy](guide/deploy.md) |
| fix something | [When something goes wrong](guide/troubleshooting.md) |
| change a rule | [factory.yml](reference/factory-yml.md) |

## Start

- [What a software factory is](start/software-factory.md): one sentence on its way from an idea to a live product
- [Getting started](start/getting-started.md): from nothing to a running product
- [Your first change](start/first-change.md): try the whole way once

## The story

- [1. A request comes in](story/request.md): three doors, and one question instead of ten
- [2. Agents build it](story/build.md): a plan, a failing test, then the code
- [3. Machines check it](story/checks.md): three questions ordinary tests do not ask
- [4. It goes out](story/release.md): one press, in waves, with a watch at the end
- [5. When it breaks](story/recovery.md): how it takes itself back
- [The whole picture](story/whole-picture.md): every step on one map

## Your part

- [Owner](roles/owner.md): sets it up and writes the rules
- [Developer](roles/developer.md): says what to build
- [Approver](roles/approver.md): decides whether it goes out
- [Colleague](roles/colleague.md): asks in the portal
- [Coding agent](roles/coding-agent.md): builds within limits

## Guides

- [Local development](guide/local-development.md): start it, and the values of your machine
- [Projects](guide/projects.md): add, remove, rename, bring your own stack
- [Coding agents](guide/coding-agents.md): Claude Code, Codex, Cursor and the agent team
- [AI assistant](guide/ai-assistant.md): an example, a support helper for the customers of a shop
- [Business requests](guide/business-requests.md): colleagues ask in a chat, agents open the pull request
- [GitHub](guide/github.md): secrets, the release bot, branch rules
- [Deploy](guide/deploy.md): Kubernetes, Railway, Coolify, several at once
- [Mobile](guide/mobile.md): updates over the air, and the stores
- [Release](guide/release.md): units, versions, and how to do it by hand
- [When something goes wrong](guide/troubleshooting.md): what you see, and where to look
- [Update from the scaffold](guide/update.md): take over newer factory files

## Reference

- [factory.yml](reference/factory-yml.md): every rule and setting
- [Make contract](reference/make-contract.md): the targets a project offers
- [Workflows](reference/workflows.md): what starts when
- [Secrets](reference/secrets.md): which ones, and when

## Decisions

- [Decision rules of the agent team](agent-team/decision-rules.md): when an agent asks, and when it decides
- [Architecture decisions](adr/README.md): why the factory is the way it is
- [0001: one file holds every rule](adr/0001-one-file-holds-every-rule.md): against rules that disagree
- [0002: a person releases, a machine does the rest](adr/0002-a-person-releases.md): the last independent look
- [0003: templates are running projects](adr/0003-templates-are-running-projects.md): so they cannot rot
