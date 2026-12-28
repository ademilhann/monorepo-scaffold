[Documentation](../README.md) / Guides

# Local development

| Command | Does |
|---------|------|
| `make doctor` | shows what this machine lacks, with the fix |
| `make init-doctor` | shows what is set up and what is missing, and sets it up with you |
| `make init-apply` | sets up on GitHub what needs no person, after one question |
| `make install` | installs the dependencies of every project and turns the git hooks on |
| `make dev` | starts every unit except the mobile app |
| `make dev-<unit>` | starts one |
| `make <project>-<target>` | runs any target of a project; `make help-<project>` lists them |
| `make factory-update` | takes over newer factory files, on a branch; see [Update from the scaffold](update.md) |
| `make check` | runs `before-commit` of every project |

## Local values

`make env` creates three files in `.<product>/`, which git ignores:

- **`local.env`** holds what `make dev-<unit>` starts with. `API_URL=x` reaches every unit, `SHOP_API__PORT=9080` reaches
  only `shop-api`, as `PORT`. Each unit already has its own port, and the frontends already know the API.
- **`deploy.env`** holds what a release by hand needs.
- **`github.env`** holds the tokens only GitHub needs, until `make init-apply` has sent them. Empty them afterwards.

`make dev-<unit>` prints the address it starts on. To move a unit, change its `__PORT` in `local.env`; for the API change
`VITE_API_URL` and `EXPO_PUBLIC_API_URL` with it, the frontends call that address. A unit started without `make`, for
example from the IDE, does not read `local.env` and listens on 8080: set `PORT` in the run configuration.

`make env-check` lists the names as set or empty and never prints a value. `make env` never changes a value you have;
it adds the ports of new units and the names of new tokens.

On a phone `localhost` is the phone: set `EXPO_PUBLIC_API_URL` to the address of your computer.

## Git hooks

- `commit-msg` checks the message against `ci.commits`.
- `pre-commit` looks for secrets, checks generated files, and runs `arch-check` of every project you touched.
- `pre-push` does nothing, unless you push with `REVIEW=1`: then the coding agent reviews the branch first.

## Dev container

The repository opens in a dev container (VS Code, GitHub Codespaces) with every tool in it.

---

[Previous: Coding agent](../roles/coding-agent.md) · [All documents](../README.md) · [Next: Projects](projects.md)
