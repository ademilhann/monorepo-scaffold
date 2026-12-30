---
name: check-dependencies
description: Lists outdated and vulnerable dependencies of the projects and upgrades them when asked. Use for "check outdated", "audit dependencies" or an upgrade.
---

# Check dependencies

Run these in each project folder (`projects[].path` in `factory.yml`), then `make <project>-audit`.

| File in the project | Outdated | Upgrade |
|---------------------|----------|---------|
| `pom.xml` | `mvn versions:display-dependency-updates versions:display-property-updates` | edit the version, keep the parent | <!-- line: stack.kotlin -->
| `package.json` | `npm outdated` | `npm install <name>@<version>` | <!-- line: stack.node, stack.react, stack.expo, stack.ai, stack.requests -->
| `app.json` (Expo) | `npx expo install --check` | `npx expo install --fix`, never a plain npm upgrade | <!-- line: stack.expo -->
| `go.mod` | `go list -u -m all` | `go get <module>@<version> && go mod tidy` | <!-- line: stack.go, stack.ai, stack.requests -->
| `requirements.txt` | `pip list --outdated` | edit the version | <!-- line: stack.python -->

Report one table: project, dependency, now, latest, patch, minor or major, and whether it closes a known
vulnerability. Upgrade only after the user picks a level, one project and one level at a time, and run
`make <project>-before-commit` after each. Stop at the first failure.

<!-- only: host.github -->
Dependabot is off. With `ci.dependabot.enabled: true` it opens grouped pull requests on the schedule set there.
<!-- /only -->
<!-- only: host.gitlab -->
GitLab has no Dependabot; Renovate does that job.
<!-- /only -->

Two things have versions outside the projects: a skill pack (`source.ref` in `factory/plugins/packs/<pack>/plugin.yml`,
updated with `make skill-pack`) and the factory itself (`make factory-update`).
