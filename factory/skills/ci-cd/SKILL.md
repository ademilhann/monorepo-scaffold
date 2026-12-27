---
name: ci-cd
description: How a pull request is checked, repaired, released, watched and rolled back, and where each rule is changed. Use when editing factory.yml, anything under factory, scripts or .github, or when explaining a check or a release.
---

# CI/CD

Every rule is in `factory.yml`. `.github/`, `make/projects.mk` and the agent folders are generated: change
`factory.yml` or the source under `factory/`, then `make factory-sync`. CI refuses a hand edit.

| Moment | Workflow | What it does |
|--------|----------|--------------|
| Pull request | `pr-check.yml` | commit names, scope, risk label, architecture, affected tests, red proof, test guard, secret scan |
| Red check on an agent branch | `ci-failure-analysis.yml` | a diagnosis and up to `ci.repair.max_attempts` repairs; protected paths are refused |
| Issue with `agent-ready`, or a mention | `agent.yml` | the coding agent implements it on a branch |
| Agent branch is ready | `open-agent-pr.yml` | opens the pull request as the release bot |
| Approve or Merge by an approver | `release-approval-trigger.yml` → `release-on-approve.yml` | gate, merge, release per unit in waves, watch, rollback |
| After a failed watch | `release-rollback.yml` | puts every unit of the release back, opens a `release-lock` issue and a revert pull request |

## Rules worth knowing
- An open box under `## Manual steps`, a missing section, a red or missing required check or an open release
  lock stops a release. A check that never ran counts as missing.
- A released unit is one deployable: a project, or one app of it. The changed paths decide which are released.
- `fix` commits must bring a test that fails on the old code. `[no-red-test]` in the body is a manual step that
  only an approver ticks.
- Actions are pinned by commit. `factory-sync` keeps a pin that was moved by hand or by Dependabot, which is off by default.
- `make factory-test` tests all of this without GitHub.
