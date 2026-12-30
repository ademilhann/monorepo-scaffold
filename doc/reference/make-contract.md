[Documentation](../README.md) / Reference

# Make contract

The factory knows nothing about Maven, npm or Go. It calls these targets in the folder of a project, and any project that has them fits in.

| Target | Must do | Called by |
|--------|---------|-----------|
| `help` | list the targets; the default | you |
| `install` | install the locked dependencies | setup in CI, `make install` |
| `dev` | start it, on `PORT`; for a UI project the app in `APP` | `make dev-<unit>`, `make try-<unit>` |
| `build` | build it | you |
| `arch-check` | fail when a dependency points the wrong way | commit hook, `arch-check-passed` |
| `test-unit` | run the fast tests | `tests-passed` |
| `test` | run every test | risky pull requests, the release |
| `before-commit` | everything a commit has to pass | you, the verifier, the mobile workflow |
| `audit` | report known vulnerabilities | the `check-dependencies` skill |

Optional:

| Target | When |
|--------|------|
| `test-migration` | the project has a database: runs every migration |
| `docker-build` | builds the image locally |
| `ota-precheck` | mobile: tells whether an update reaches the installed apps |
| the target in `ci.flows.target` | the project named in `ci.flows.project`: browser tests across projects |

A target succeeds silently or fails with a readable message and an exit code other than zero. It works from a clean clone after `install`.
The image listens on 8080 as a numeric user that is not root and answers the path under `health`.

---

[Previous: Defaults and alternatives](choices.md) · [All documents](../README.md) · [Next: Plugin contract](plugin-contract.md)
