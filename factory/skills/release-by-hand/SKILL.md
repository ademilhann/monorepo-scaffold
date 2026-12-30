---
name: release-by-hand
description: How versions move and how to release or undo by hand when the pipeline cannot. Use when the user asks about a version bump, a manual release, or an undo.
---

# Release

The normal release is an Approve. The level comes from the commits: `BREAKING CHANGE:` is a major, `feat` a
minor, anything else a patch. Each unit has its own version, its own `release-<unit>` branch and its own entry
in `doc/changelog/<unit>.md`.

First look whether the pipeline can do it. <!-- only: host.github -->Approve again or run `deploy.yml`.<!-- /only --><!-- only: host.gitlab -->Start a pipeline on the default branch with
`UNIT` and `OPERATION`.<!-- /only -->

When the Git host is down, a person (never an agent) runs from their machine:

```bash
make env-check ENV_FILE=deploy
make deploy UNIT=<unit> BUMP=patch
make undo UNIT=<unit>
```

`make deploy` takes the default branch from the remote, runs the checks, builds, scans, asks, then pushes and
rolls out. The secrets come from the ignored `deploy.env`; `make env` creates it.
It works for every target, because it calls the same driver as the pipeline.<!-- only: stack.expo --> A mobile project has no release by hand
here; see `mobile-release`.<!-- /only -->
