# Guide for coding agents

This file applies to every coding agent and every person in this repository. `CLAUDE.md` only imports it. Each
project has its own `AGENTS.md`; where it says something else, the project wins for its own folder.

## Map

```
factory.yml     every rule of the software factory, the projects and the deploy targets
factory/        what .github, the agent files and the make targets are generated from
code/<product>/ the projects, one folder each
scripts/        what CI and the make targets run
make/           the make targets of the root, by subject
k8s/            manifests, only when a project runs on Kubernetes
doc/            all documentation; never create a docs/ folder
tasks/          the working memory of long tasks
```

<!-- factory:projects -->
<!-- factory:end -->

`make help` lists the commands. `make <project>-<target>` runs a target of one project, `make dev-<unit>` starts one.
Run `make doctor` when a build behaves oddly.

Specs go to `doc/superpowers/specs/YYYY-MM-DD-<topic>-design.md` and plans to
`doc/superpowers/plans/YYYY-MM-DD-<topic>.md`. This overrides the default path of any skill or plugin.

**Generated files.** `.github/`, `.claude/`, `.codex/`, `.cursor/`, `.agents/` and `make/projects.mk` come from
`factory.yml` and `factory/`. Change the source, run `make factory-sync` and commit both.

## Skills

Knowledge that one kind of task needs is a skill, and a skill is as binding as this file.

| Skill | Load it when |
|-------|--------------|
| `agent-team` | a request goes from analysis to a ready pull request |
| `new-slice`, `db-migration` | changing an API endpoint, a slice or the database schema |
| `new-page`, `offline-first-pwa` | changing a page, an app, a shared view model or an installable web app |
| `new-feature`, `mobile-release` | changing a mobile screen, or anything about builds and updates |
| `ci-cd`, `pre-push-review`, `release` | changing the factory, explaining a check, reviewing or releasing by hand |
| `commit`, `push`, `issue`, `check-deps`, `prompt-improver` | the daily routine |

## Commits

`<type>(<scope>): <description>`, for example `feat(<project>): add product search`.

- Types and extra scopes are under `ci.commits` in `factory.yml`. Every project and released unit is a scope.
- English, lower case, imperative, at most 72 characters.
- A breaking change gets a footer `BREAKING CHANGE: <what breaks>` after a blank line, never a `!`.
- Show the message before you commit.

## How to work

- **Think first.** Say what you assume. When a request has two readings, name them. Push back when a simpler way exists.
- **Plan** anything with three or more steps. Stop and plan again when it goes sideways.
- **A clear bug report needs no questions.** Find the cause, write the failing test, fix it.
- **Prove it.** Work is done when its checks ran and passed. Say which did not run.
- **Learn.** After a correction, add the rule that prevents it to `tasks/lessons.md` and read that file when you start.
- **Long tasks** keep a `tasks/<id>/state.md`; see `tasks/README.md`.

## Code standard

### Dependencies point inward

Every project is an onion. The inner ring declares what it needs as an interface, the outer ring implements it, and the
composition root (`di`, `app`) wires both and holds no logic. Each project checks this with `make arch-check`; a
violation is a build failure. Never route an import through a re-export to get around it.

| Kind of project | Rings, innermost first |
|-----------------|------------------------|
| API | `tech` → `tool` → `cs` or `iam` → `modules` → `api` or `bff`; in a slice `domain` → `infrastructure` or `rest` |
| UI | `common/core` → `common/domain` → `common/infra` or `common/ui` → `common/ui/react` → `ui/<app>` |
| Mobile | `domain` → `infra` → `ui/kit` → `ui/features` → `app`, on top of the shared kernel of the UI |
| AI | `request` or `account` → `store`, `agent` or `web` → `app` |

### The outermost ring decides nothing

A controller reads the request and calls one collaborator. A view reads a state that is ready to show and calls an
action. A branch, a format or a rule belongs one ring in.

### No comments in code

A comment says what the code failed to say. Extract a method, name a constant, write a value object or a test name
instead. Work for later is an issue. Configuration, make files and documents carry prose freely.

### Name the concept

| You see | It wants to be |
|---------|----------------|
| the same parameters across two or three layers | one request object |
| the same check or literal in two places | a value object that owns the rule |
| a class that changes for two reasons | two classes |
| a flag that picks between two behaviours | two methods, or two implementations of a port |
| a business rule that knows a framework | a port in the inner ring |

Name what exists; do not build for what might. No interface, generic or registry for a single implementation, except
a port that keeps a boundary.

## Guardrails

1. **Only a person releases.** An approver's Approve or Merge starts the release. An agent never merges, approves,
   deploys, dispatches a release workflow, ticks a manual step or closes a release lock.
2. **Agents push only branches with an agent prefix** (`ci.branches.agent_prefixes`) and never force.
3. **Test first.** A feature or a fix starts with a failing test. CI checks it for fixes. A test class is named after the
   class it tests and extended when it exists. Never delete, skip or loosen a test to get green.
4. **One concern per pull request.** A change across projects is one concern when it serves one goal.
5. **Ask before** a new dependency, an external service, a change to authentication, a schema or an endpoint contract
   that was not part of the request. `doc/agent-team/decision-rules.md` draws the line.
6. **Secrets never enter the repository.** Local values live in the ignored env folder that `make env` creates.

## Before you say done

`make <project>-before-commit` for every project you touched. A change in the shared kernel of the UI also needs the
mobile project's. A change under `factory/` or `scripts/` needs `make factory-test`.
