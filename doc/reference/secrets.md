[Documentation](../README.md) / Reference

# Secrets

`make init-doctor` lists the ones your `factory.yml` needs, opens the page that makes each of them, and sends them to <!-- only: host.github -->GitHub<!-- /only --><!-- only: host.github and host.gitlab --> or <!-- /only --><!-- only: host.gitlab -->GitLab<!-- /only -->. Values for a release by hand also live in `.<product>/deploy.env`.
`make apply` sends what you wrote there and into <!-- only: host.github -->`.<product>/github.env`<!-- /only --><!-- only: host.github and host.gitlab --> or <!-- /only --><!-- only: host.gitlab -->`.<product>/gitlab.env`<!-- /only -->, without a question for each. <!-- only: host.github -->The release bot, <!-- /only -->`KUBECONFIG` and `BUILD_ENV_<UNIT>` stay with `make init-doctor`.

| Name | Needed when | What it is |
|------|-------------|------------|
| `CLAUDE_CODE_OAUTH_TOKEN` | a job in CI uses `claude` | printed by `claude setup-token` <!-- line: agent.claude --> |
| `OPENAI_API_KEY` | a job in CI uses `codex` | API key <!-- line: agent.codex --> |
| `CURSOR_API_KEY` | a job in CI uses `cursor` | API key from the Cursor dashboard <!-- line: agent.cursor --> |
| `GEMINI_API_KEY` | a job in CI uses `gemini` | API key from Google AI Studio <!-- line: agent.gemini --> |
| `MODEL_API_KEY` | `agents.servers`, optional | key of your own model server; it replaces the key of the agent <!-- line: model.ollama --> |
| `REPO_PAT` | `host: github` | [token that releases](../guide/github.md#the-token-that-releases) <!-- line: host.github --> |
| `GITLAB_TOKEN` | `host: gitlab` | [token that sets up and releases](../guide/gitlab.md#set-it-up) <!-- line: host.gitlab --> |
| `RELEASE_BOT_APP_ID`, `RELEASE_BOT_PRIVATE_KEY` | optional | [the release bot](../guide/github.md#the-release-bot) <!-- line: host.github --> |
| `DIGITALOCEAN_ACCESS_TOKEN` | a cluster or registry at DigitalOcean | API token <!-- line: target.kubernetes, registry.digitalocean --> |
| `KUBECONFIG` | a target with `auth: kubeconfig` | the whole file, in the pipeline only; a release by hand uses the one `kubectl` uses <!-- line: target.kubernetes --> |
| `RAILWAY_TOKEN` | a Railway target | project token of the environment <!-- line: target.railway --> |
| `COOLIFY_TOKEN` | a Coolify target | API token <!-- line: target.coolify --> |
| `REGISTRY_USERNAME`, `REGISTRY_PASSWORD` | `registry.provider: custom`; for the registry of the Git host only by hand | registry login |
| `EXPO_TOKEN` | a mobile project | Expo access token <!-- line: stack.expo --> |
| `BUILD_ENV_<UNIT>` | optional, UI units | build arguments, one `KEY=VALUE` per line; they end up in the bundle and are public <!-- line: stack.react --> |

<!-- only: host.gitlab -->
On GitLab every secret is a protected variable, which only `main` and the release branches read. The key of the agent and `BUILD_ENV_<UNIT>` are not protected, because a
merge request needs them: whoever may push a branch can use them.
<!-- /only -->

A job in CI is the `ci_runner`, or the `tool` of a line under `agents.jobs` or `agents.roles.security`. Only the tools that CI uses need a secret there.

<!-- only: target.railway, target.coolify -->
One token serves every target of the same provider.
<!-- /only -->

Values an application needs at run time never pass through <!-- only: host.github -->GitHub<!-- /only --><!-- only: host.github and host.gitlab --> or <!-- /only --><!-- only: host.gitlab -->GitLab<!-- /only -->. *Settings of `<unit>`* in `make init-doctor` keeps them in `.<product>/<unit>.env` and
sends them to the provider<!-- only: target.kubernetes -->: the secret `<unit>-env` in Kubernetes<!-- /only -->.

---

[Previous: Workflows](workflows.md) · [All documents](../README.md) · [Next: Decision rules of the agent team](../agent-team/decision-rules.md)
