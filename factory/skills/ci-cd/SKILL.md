---
name: ci-cd
description: How a pull request is checked, repaired, released, watched and rolled back, and where each rule is changed. Use when editing factory.yml, anything under factory, scripts or the pipeline, when adding a plugin, or when explaining a check, a release, what an agent cost or the review before a push.
---

# CI/CD

Every rule is in `factory.yml`. The pipeline, `make/projects.mk` and the agent folders are generated: change
`factory.yml` or the source under `factory/`, then `make factory-sync`. CI refuses a hand edit. `make plan` shows what
differs here, on the Git host and where the units run. `make apply` changes it, so a person runs that.

## What runs when

<!-- only: host.github -->
| Moment | Workflow | What it does |
| -------- | ----------------- | -------------- |
| Pull request | `pr-check.yml` | the steps below, risk label, architecture, affected tests, secret scan |
| Red check on an agent branch | `ci-failure-analysis.yml` | a diagnosis and up to `ci.repair.max_attempts` repairs; protected paths are refused |
| Issue with `agent-ready`, or a mention | `agent.yml` | the coding agent implements it on a branch |
| Agent branch is ready | `open-agent-pr.yml` | opens the pull request as the release bot |
| Approve or Merge by an approver | `release-approval-trigger.yml`, `release-on-approve.yml` | gate, merge, release per unit in waves, watch, rollback |
| After a failed watch | `release-rollback.yml` | puts every unit of the release back, opens a `release-lock` issue and a revert |
| After a repair or a rollback | `retro.yml` | an agent proposes the missing test or rule in a pull request |
| After agent runs | `agent-runs.yml` | writes their records to the branch `agent-runs` |
<!-- /only -->
<!-- only: host.gitlab -->
| Moment | Where | What it does |
| -------- | -------- | -------------- |
| Pull request | pipeline of the merge request | the steps below, risk label, architecture, affected tests, secret scan |
| Approve or Merge by an approver | webhook, pipeline of the default branch | gate, merge, release per unit in waves, watch, rollback |
| After a failed watch | the same pipeline | puts every unit of the release back, opens a `release-lock` issue and a revert |
| After agent runs | a later pipeline of the default branch | writes their records to the branch `agent-runs` |

`doc/guide/gitlab.md` lists what GitLab does not do.
<!-- /only -->

The scripts under `scripts/ci` decide and know no host; they call
`host <action>`.

## Steps of a pull request

`ci.steps` lists them, and a line taken out is a step that is gone: `branch_name`, `commit_lint`, `migrations`,
`red_proof`, `test_guard`, `security_review` and `digest`. Each is a folder in `factory/plugins/steps`. The secret scan,
the tests, the check of generated files and the approval of a person are not steps, so nobody can take them out.

`security_review` reads the change the way an attacker would and writes a comment. It warns and never blocks.

## Agents in CI

- `agents.jobs` names the tool, server, model and limit of each job. `hard_model` is used from the second repair on
  and for work with the label of a high risk.
- `agents.roles.<agent>.enabled: false` turns an agent off, and with it the step it works in.
- `max_usd` stops one run<!-- only: not agent.claude -->, which only Claude Code can do<!-- /only --><!-- only: agent.claude --> of Claude Code<!-- /only -->. `agents.monthly_usd` starts no agent once the month has cost that much.
- `make agent-runs MONTH=2026-12` shows what ran and what it cost. A record holds numbers, never a prompt or an answer.

## Plugins

A target, registry, agent, model server, Git host, step and skill pack are each a folder in `factory/plugins` with a
`plugin.yml`. Read `doc/reference/plugin-contract.md` before you add or change one, and start with its test.

## Review before a push

A plain push reviews nothing. `REVIEW=1 git push` runs `scripts/agent/review.sh` from the pre-push hook and stops the
push when a reviewer finds a blocker. `make review` runs the same without a push; `RANGE=<from>...<to>` picks another
range. The reviewer of every project the diff touches looks at it, then the security agent, each with the tool and model
of its role. The `challenger` then tries to prove a blocker wrong, by reading; it stands unless every one is refuted. `ci.review` holds the time limit and the largest diff. A review that could not run says so and does not
count as passed.

## Rules worth knowing

- An open box under `## Manual steps`, a missing section, a red or missing required check or an open release
  lock stops a release. A check that never ran counts as missing.
- A released unit is one deployable: a project, or one app of it. The changed paths decide which are released.
- `fix` commits must bring a test that fails on the old code. `[no-red-test]` in the body is a manual step that
  only an approver ticks.
- Actions are pinned by commit. `factory-sync` keeps a pin that was moved by hand or by Dependabot, which is off by default.
- `make factory-test` tests all of this without a Git host.
