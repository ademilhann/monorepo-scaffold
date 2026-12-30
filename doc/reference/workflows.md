[Documentation](../README.md) / Reference

# Workflows

<!-- only: host.gitlab -->
This page is about GitHub. [GitLab](../guide/gitlab.md#what-happens) has one pipeline that does the same jobs.
<!-- /only -->

Generated into `.github/workflows` from `factory/plugins/hosts/github/workflows`. One that has no use for your `factory.yml` is not generated.

| Workflow | Starts on | Does |
|----------|-----------|------|
| `pr-check.yml` | pull request | names, scope, risk, architecture, affected tests, red proof, test guard, security review, secret scan; posts `arch-check-passed` and `tests-passed` |
| `ci-failure-analysis.yml` | a failed check | explains it; on an agent branch repairs it |
| `agent.yml` | label, mention or requested changes, by an approver | lets the coding agent work |
| `build-request.yml` | the request portal, when its model is not Claude | lets the coding agent write the code of a request, without a right to push <!-- line: stack.requests --> |
| `retro.yml` | a merged pull request that was repaired or takes a release back; by hand | proposes the missing test or rule |
| `agent-runs.yml` | after a workflow with an agent | keeps the [records](../guide/coding-agents.md#what-it-costs) on the branch `agent-runs` |
| `open-agent-pr.yml` | by hand or by an agent | opens the pull request as the release bot |
| `release-approval-trigger.yml` | review, merge or edited body | starts the release |
| `release-on-approve.yml` | the trigger | gate, merge, release, watch, roll back, report |
| `release-unit.yml`, `merge-release.yml`, `release-mobile.yml` | the release | one unit: version, branch, publish |
| `deploy.yml` | push to `release-<unit>`, the release, by hand | test, build, scan, push, deploy, smoke check |
| `mobile.yml` | the release, by hand | everything that calls EAS <!-- line: stack.expo --> |
| `release-rollback.yml` | a failed watch, by hand | puts a whole release back, opens the lock and the revert |
| `security.yml` | default branch, weekly | CodeQL and Scorecard, while the repository is public |

To change one, edit its source and run `make factory-sync`. The sources know three things beyond YAML: `%%path.in.factory%%` for a value,
`%%json:path%%` for a list, and `#% if flag` … `#% end` for a block. The flags are in `factory/lib/context.mjs`.

---

[Previous: Plugin contract](plugin-contract.md) · [All documents](../README.md) · [Next: Secrets](secrets.md)
