# Contributing

Thank you for helping. Small pull requests with one concern are the easiest to take.

1. For anything larger than a fix, open an issue first, so we agree on the direction.
2. `make doctor`, then `make install-hooks`.
3. Write the test first. Follow the Code Standard in [AGENTS.md](AGENTS.md); it applies to people and agents.
4. Run what your change touches:

| You changed | Run |
|-------------|-----|
| `factory/`, `scripts/`, `make/` | `make -k -j4 factory-test` |
| `templates/<name>` | `make -C templates/<name> install before-commit` |
| the wizard | `make init CONFIG=factory/tests/answers.yml` **in a copy** of the repository |

5. Commit as `<type>(<scope>): <description>`; the hook checks it. The scopes are `root`, `factory`, `k8s`, `deps` and `all`.

## Good to know
- `make init` turns the working copy into a product. Never run it in the clone you contribute from.
- `.github/workflows` of a product is generated from `factory/plugins/hosts/github/workflows`. Here it holds only the CI of the scaffold.
- A template stays a running project named `sf`, says Hello World, and has as few dependencies as it can.
- A new stack needs an entry in `factory/stacks.yml`, a template, a `factory/roles/reviewer-<stack>.md`, a line in the wizard and in
  `factory/tests/answers.yml`.
- Contributions are under the [MIT license](LICENSE).
