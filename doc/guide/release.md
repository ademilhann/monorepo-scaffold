[Documentation](../README.md) / Guides

# Release

This page has the exact rules. [It goes out](../story/release.md) and [When it breaks](../story/recovery.md) tell the same as a story.

## What happens after an Approve

1. **Gate.** The approval is for the last commit and from an approver, the manual steps are ticked, the required checks are green, no
   release lock is open, and a request branch changed only product code. Otherwise the pull request gets `release:refused` and a
   comment that says why. Fix it and approve again.
2. **Before.** Every address is asked once, so an app that was down already is not blamed on this release.
3. **Merge**, squashed.
4. **Release in waves**: APIs first, then everything that calls them. Per unit: version, changelog, release branch, tests, image, scan, deploy, smoke check.
   A failed API stops the rest.
5. **Watch.** Every address is asked several times. The mobile update opens to everyone.
6. **Report** as a comment.

When the watch fails, every unit of that release goes back to its previous version. A `release-lock` issue stops further releases of those units and
a pull request with the revert waits for you. The pull request that fixes it says `Closes #<lock>`.

A rollback puts the previous image back. It does not undo a database migration, which is why a migration has to work with the
previous version too.

## Which units
The changed paths decide. A change in the shared kernel releases every app that is built from it; a change in the folder of one app releases
that app. Markdown never releases anything.

## Which version
`BREAKING CHANGE:` in a commit makes a major, `feat` a minor, everything else a patch.

## By hand
For the day the pipeline is down. It needs Docker, the tool of your target and a filled `deploy.env`.

```bash
make deploy UNIT=shop-api BUMP=patch
make undo UNIT=shop-api
```

`make deploy` releases the default branch as it is on <!-- only: host.github -->GitHub<!-- /only --><!-- only: host.github and host.gitlab --> or <!-- /only --><!-- only: host.gitlab -->GitLab<!-- /only -->, never your working copy. It runs the checks, builds, scans, then asks.

---

[Previous: Mobile](mobile.md) · [All documents](../README.md) · [Next: When something goes wrong](troubleshooting.md)
