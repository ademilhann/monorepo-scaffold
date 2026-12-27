[Documentation](../README.md) / Reference

# Workflows

Generated into `.github/workflows` from `factory/workflows`. One that has no use for your `factory.yml` is not generated.

| Workflow | Starts on | Does |
|----------|-----------|------|
| `pr-check.yml` | pull request | names, scope, risk, architecture, affected tests, red proof, test guard, secret scan; posts `arch-check-passed` and `tests-passed` |
| `ci-failure-analysis.yml` | a failed check | explains it; on an agent branch repairs it |
| `agent.yml` | label, mention or requested changes, by an approver | lets the coding agent work |
| `open-agent-pr.yml` | by hand or by an agent | opens the pull request as the release bot |
| `release-approval-trigger.yml` | review, merge or edited body | starts the release |
| `release-on-approve.yml` | the trigger | gate, merge, release, watch, roll back, report |
| `release-unit.yml`, `merge-release.yml`, `release-mobile.yml` | the release | one unit: version, branch, publish |
| `deploy.yml` | push to `release-<unit>`, the release, by hand | test, build, scan, push, deploy, smoke check |
| `mobile.yml` | the release, by hand | everything that calls EAS |
| `release-rollback.yml` | a failed watch, by hand | puts a whole release back, opens the lock and the revert |
| `security.yml` | default branch, weekly | CodeQL and Scorecard, while the repository is public |

To change one, edit its source and run `make factory-sync`. The sources know three things beyond YAML: `%%path.in.factory%%` for a value,
`%%json:path%%` for a list, and `#% if flag` … `#% end` for a block. The flags are in `factory/lib/context.mjs`.

---

[Previous: Make contract](make-contract.md) · [All documents](../README.md) · [Next: Secrets](secrets.md)
