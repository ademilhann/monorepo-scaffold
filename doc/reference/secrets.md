[Documentation](../README.md) / Reference

# Secrets

`make init-doctor` lists the ones your `factory.yml` needs, opens the page that makes each of them, and sends them to GitHub. Values for a release by hand also live in `.<product>/deploy.env`.
`make init-apply` sends what you wrote there and into `.<product>/github.env`, without a question for each. The release bot, `KUBECONFIG` and `BUILD_ENV_<UNIT>` stay with `make init-doctor`.

| Name | Needed when | What it is |
|------|-------------|------------|
| `CLAUDE_CODE_OAUTH_TOKEN` | `ci_runner: claude` | printed by `claude setup-token` |
| `OPENAI_API_KEY` | `ci_runner: codex` | API key |
| `CURSOR_API_KEY` | `ci_runner: cursor` | API key from the Cursor dashboard |
| `REPO_PAT` | always | [token that releases](../guide/github.md#the-token-that-releases) |
| `RELEASE_BOT_APP_ID`, `RELEASE_BOT_PRIVATE_KEY` | optional | [the release bot](../guide/github.md#the-release-bot) |
| `DIGITALOCEAN_ACCESS_TOKEN` | a cluster or registry at DigitalOcean | API token |
| `KUBECONFIG` | a target with `auth: kubeconfig` | the whole file, on GitHub only; a release by hand uses the one `kubectl` uses |
| `RAILWAY_TOKEN` | a Railway target | project token of the environment |
| `COOLIFY_TOKEN` | a Coolify target | API token |
| `REGISTRY_USERNAME`, `REGISTRY_PASSWORD` | `registry.provider: custom`; for `ghcr` only by hand | registry login |
| `EXPO_TOKEN` | a mobile project | Expo access token |
| `BUILD_ENV_<UNIT>` | optional, UI units | build arguments, one `KEY=VALUE` per line; they end up in the bundle and are public |

One Railway token and one Coolify token serve every target of that kind.

Values an application needs at run time never pass through GitHub. *Settings of `<unit>`* in `make init-doctor` keeps them in `.<product>/<unit>.env` and
sends them to the provider: `<unit>-env` in Kubernetes, the variables of the service at Railway and Coolify.

---

[Previous: Workflows](workflows.md) · [All documents](../README.md) · [Next: Decision rules of the agent team](../agent-team/decision-rules.md)
