---
name: release
description: How versions move and how to release or undo by hand when GitHub Actions cannot. Use when the user asks about a version bump, a manual release, or an undo.
---

# Release

The normal release is an Approve. The level comes from the commits: `BREAKING CHANGE:` is a major, `feat` a
minor, anything else a patch. Each unit has its own version, its own `release-<unit>` branch and its own entry
in `doc/changelog/<unit>.md`.

When GitHub Actions is down, a person (never an agent) runs from their machine:

```bash
make env-check ENV_FILE=deploy
make deploy UNIT=<unit> BUMP=patch
make undo UNIT=<unit>
```

`make deploy` takes the default branch from the remote, runs the checks, builds, scans, asks, then pushes and
rolls out. The secrets come from the ignored `deploy.env`; `make env` creates it.
