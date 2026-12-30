[Documentation](../README.md) / Guides

# When something goes wrong

| You see | Look at |
|---------|---------|
| `… does not match factory.yml` | someone edited a generated file. Change its source, `make factory-sync`, commit |
| `release:refused` on a pull request | the comment below it names the reason. After fixing it, approve again |
| Nothing happens after an Approve | is the login in `repository.approvers`? Was a commit pushed after the approval? Is <!-- only: host.github -->`REPO_PAT`<!-- /only --><!-- only: host.gitlab -->the token of the pipeline<!-- /only --> still valid? |
| A pull request has no checks | GitHub starts none for a pull request that a workflow opened with `GITHUB_TOKEN`. Close it and use `open-agent-pr.yml` | <!-- line: host.github -->
| The commit hook refuses a secret that is none | add `gitleaks:allow` to the line, or a rule to `scripts/security/gitleaks.toml` |
| `tests-passed` says nothing ran | the last commit carries `[skip-tests]`. Push one without it, or acknowledge it under `## Manual steps` |
| Red proof failed | the test of the `fix` also passes on the old code. Make it fail there first |
| `make factory-update` lists files both sides changed | solve the marked lines, `git add` the files, then `make factory-sync && make factory-test`. See [Update from the scaffold](update.md) |
| The page says "The API does not answer" | is the API running, and is its `CORS_ORIGIN` the address of the page? |
| Kubernetes cannot pull the image | `make k8s-bootstrap` with `REGISTRY_USERNAME` and `REGISTRY_PASSWORD` in `deploy.env` | <!-- line: target.kubernetes -->
| The rollout never gets ready | `kubectl describe pod` in the namespace: often a missing value in `<unit>-env` or too little memory | <!-- line: target.kubernetes -->
| Every release waits | an open issue with `release-lock`. Fix the cause, close it through a pull request with `Closes #<number>` |
| An app update reached nobody | `make <project>-ota-precheck` | <!-- line: stack.expo -->
| Maven builds on the wrong JDK | `make` finds the right JDK by itself once it is installed: `make init-doctor` installs it. For `mvn` typed by hand and for the IDE, set `JAVA_HOME` to the folder `make doctor` shows | <!-- line: stack.kotlin -->

## Production is down now
1. A release in the last minutes? Wait for its comment: the rollback is on its way.
2. Otherwise <!-- only: host.github -->run the workflow **Deploy** with<!-- /only --><!-- only: host.gitlab -->start a pipeline with `OPERATION`<!-- /only --> *rollback* on the release branch of the unit, or `make undo UNIT=<unit>` from your machine.
3. Find the cause afterwards. A rolled back unit stays locked until you did.

---

[Previous: Release](release.md) · [All documents](../README.md) · [Next: Update from the scaffold](update.md)
