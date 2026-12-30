[Documentation](../README.md) / Guides

# GitLab

The factory runs on gitlab.com and on a GitLab server of your own, version 17.7 or newer; it was tried out on 19.7. The free edition is enough: approval, checks and rollback are decided
by the scripts of the factory, so nothing here depends on a paid feature.

```yaml
repository: { host: gitlab, address: "https://git.acme.example", owner: teams/web, name: shop, approvers: [ada] }
registry: { provider: gitlab, image_prefix: registry.acme.example/teams/web/shop }
```

Leave `address` and `image_prefix` out on gitlab.com. `make init` asks for all of it. To move a product from GitHub, change `host` in `factory.yml`, run
`make factory-sync`, point `origin` to the new project and run `make apply`.

## Set it up

1. Create a token with the scopes `api` and `write_repository`. `make init-doctor` opens the page, filled in.
2. Write it into `.<product>/gitlab.env` as `GITLAB_TOKEN`, next to the other tokens you have.
3. Commit, look at `make plan`, and run `make apply`.

It creates the project (private), the labels, the merge settings, the webhook, the variables and the protected branches, and pushes the main branch the
first time. A second run does only what is missing or was changed by hand. Keep `GITLAB_TOKEN` in the file: `make plan` reads GitLab with it.

**Whose token?** The pipeline merges, comments and releases as the owner of this token, who has to be a maintainer. Take an account of its own for it when
you can: it is then plain in the history what the factory did, and your own rights stay with you. The approvers stay the people in `repository.approvers`.

## What the runner needs

- The Docker executor, with **privileged** containers for the jobs `image:<unit>`: they build in Docker-in-Docker. The runners of gitlab.com have both.
- The images of Docker Hub, and for the scan the database of Trivy. A server without internet needs a mirror for both.
- One runner is enough. The jobs of a release then run one after the other.

A runner that starts privileged containers trusts whoever may push. On your own server, keep it for this group.

## What happens

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  MR["Merge request"]:::person --> Checks["Checks<br/>without any token"]:::machine --> You(["You approve"]):::person --> Hook["Webhook starts<br/>the pipeline of main"]:::machine --> Gate["Gate reads approval<br/>and checks, merges"]:::machine --> Ship["Test, image, deploy,<br/>watch, roll back"]:::machine
```

The jobs of a merge request see no token that may write. Everything that merges or deploys runs from `main`, so a merge request cannot change the gate that
lets it in. An approval counts only for the commit it was given to; after a new push the factory asks for another one.

Pipelines named *Nothing to do* are events that need no answer. They run no job and cost nothing.

| You want | Do |
|----------|----|
| start a release that stopped | approve again, or edit the description of the merged request |
| deploy a unit again, or undo its last rollout | *Build > Pipelines > New pipeline* on `main`, with `UNIT` and `OPERATION` |
| run without the red proof | tick the box the check names, then run the job again |

## What stays on GitHub

`make plan` names these under *Not possible here* when your `factory.yml` asks for them.

- **Mobile releases.** The app is checked, but nothing publishes an update or a store build.
- **The agent on issues and red checks.** Steps that ask an agent work; it does not take issues or repair a check.
- **Learning from a failure.** No agent proposes the missing test after a repair or a rollback.
- **Business requests.** The portal opens its pull requests through a GitHub App.
- **Dependency updates.** GitLab has no Dependabot. [Renovate](https://docs.renovatebot.com) does this job.
- **CodeQL and Scorecard.** The secret scan and the image scan run.

## When something is wrong

| You see | Because |
|---------|---------|
| an approval starts nothing | the webhook is off or gone: `make plan` shows it, `make apply` connects it again |
| `image:<unit>` cannot reach Docker | the runner is not privileged |
| a job stays *pending* | no runner takes it: look under *Settings > CI/CD > Runners* |
| *refused GITLAB_TOKEN* | it has ended; a token lives a year at most. Write a new one into `gitlab.env`, delete the variable in GitLab and run `make apply` |

---

---

[Previous: GitHub](github.md) · [All documents](../README.md) · [Next: Deploy](deploy.md)
