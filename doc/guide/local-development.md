[Documentation](../README.md) / Guides

# Local development

| Command | Does |
|---------|------|
| `make doctor` | shows what this machine lacks, with the fix |
| `make init-doctor` | shows what is set up and what is missing, and sets it up with you |
| `make panel` | the same [in your browser](../start/getting-started.md#the-same-in-your-browser), and every setting and command |
| `make settings` | changes those settings in the terminal |
| `make plan` | shows how <!-- only: host.github -->GitHub<!-- /only --><!-- only: host.github and host.gitlab --> or <!-- /only --><!-- only: host.gitlab -->GitLab<!-- /only -->, the places it runs and the generated files differ from `factory.yml` |
| `make apply` | [makes them match](../start/getting-started.md#plan-and-apply-whenever-factoryyml-changes), after one question |
| `make send` | commits everything you changed, pushes it, and opens a pull request when the main branch is protected |
| `make latest` | brings the newest main branch to this machine; refuses when something here was never sent |
| `make install` | installs the dependencies of every project and turns the git hooks on |
| `make dev` | starts every unit except the mobile app |
| `make dev-<unit>` | starts one |
| `make try-<unit>` | starts one, looks at it and stops it again |
| `make <project>-<target>` | runs any target of a project; `make help-<project>` lists them |
| `make skill-pack` | gives every coding agent [skills of your own](coding-agents.md#skills-of-your-own) |
| `make agent-runs` | shows what the agents did in CI this month and [what it cost](coding-agents.md#what-it-costs) |
| `make factory-update` | takes over newer factory files, on a branch; see [Update from the scaffold](update.md) |
| `make check` | runs `before-commit` of every project |

## Local values

`make env` creates three files in `.<product>/`, which git ignores:

- **`local.env`** holds what `make dev-<unit>` starts with. `API_URL=x` reaches every unit, `SHOP_API__PORT=9080` reaches
  only `shop-api`, as `PORT`. Each unit already has its own port, and the frontends already know the API.
- **`deploy.env`** holds what a release by hand needs.
- <!-- only: host.github -->**`github.env`**<!-- /only --><!-- only: host.github and host.gitlab --> or <!-- /only --><!-- only: host.gitlab -->**`gitlab.env`**<!-- /only --> holds the tokens only the Git host needs, until `make apply` has sent them. Empty them afterwards<!-- only: host.gitlab -->; only `GITLAB_TOKEN` stays<!-- /only -->.

`make dev-<unit>` prints the address it starts on. To move a unit, change its `__PORT` in `local.env`; for the API change
`VITE_API_URL` and `EXPO_PUBLIC_API_URL` with it, the frontends call that address. A unit started without `make`, for
example from the IDE, does not read `local.env` and listens on 8080: set `PORT` in the run configuration.

`make env-check` lists the names as set or empty and never prints a value. `make env` never changes a value you have;
it adds the ports of new units and the names of new tokens.

On a phone `localhost` is the phone: set `EXPO_PUBLIC_API_URL` to the address of your computer.

## Try one
`make try-<unit>` answers the question tests leave open: does it start, and does it show something? It takes a free port, so a running `make dev` stays as it is.

```bash
make try-shop-api OPEN="/api/v1/greetings?name=Ada"      # an answer that is not a success fails
RUN='curl -sf "$UNIT_URL/bff/v1/home"' make try-shop-api   # any command, with the address in UNIT_URL
make try-shop-ui-web WITH=shop-api OPEN=/                # a page together with the API it calls
```

A page is opened in the Chrome or Chromium of your machine without a window: you get its text, its console and the place of a picture. An empty page and an
error in the console fail. Without a browser it says that nobody looked. `CHROMIUM_PATH` names another one, and `START_TIMEOUT` waits longer than 180 seconds.
<!-- only: stack.requests -->The request portal starts a throwaway database for it, so it needs Docker, except with SQLite. <!-- /only --><!-- only: stack.expo -->The mobile app has no address: use `make dev-<unit>`.<!-- /only -->

## Git hooks

- `commit-msg` checks the message against `ci.commits`.
- `pre-commit` looks for secrets, checks generated files, and runs `arch-check` of every project you touched.
- `pre-push` does nothing, unless you push with `REVIEW=1`: then the reviewers and the security agent look at the branch first.

## Dev container

The repository opens in a dev container (VS Code, GitHub Codespaces) with every tool in it.

---

[Previous: Coding agent](../roles/coding-agent.md) · [All documents](../README.md) · [Next: Projects](projects.md)
