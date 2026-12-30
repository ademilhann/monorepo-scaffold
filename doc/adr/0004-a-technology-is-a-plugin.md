[Documentation](../README.md) / Decisions

# 0004: a technology is a plugin with a contract

**Context.** The name of one deploy provider stood in 14 files. Adding one meant finding them all, and forgetting one showed only in a release.

**Decision.** A technology is one folder under `factory/plugins`, with a manifest and a fixed set of functions. The factory finds the folders, checks
the [contract](../reference/plugin-contract.md) before anything else runs, and names no provider itself. Deploy targets are the first kind.

**Consequences.** Adding or removing one touches one folder. The contract has a version, so an old plugin is refused with a message and does not fail
halfway. Signing in to a cluster is still a part of the action `setup-deploy`, and the wizard still looks at clusters itself.

---

[Previous: 0003: templates are running projects](0003-templates-are-running-projects.md) · [All documents](../README.md) · [Next: 0005: on every host the gate runs from the default branch](0005-the-gate-runs-from-the-default-branch.md)
