[Documentation](../README.md) / Reference

# factory.yml

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  File["factory.yml"]:::person -- "make factory-sync" --> Made["Workflows, agent files,<br/>make targets"]:::machine
  File -- "read when they run" --> Scripts["Scripts"]:::machine
```

Three ways to change it, and they can be mixed:

- **In the browser:** `make panel`, then *Settings* for forms or *factory.yml* for the whole text.
- **In the terminal:** `make settings` lists the same settings and asks for a new value; `-` empties one.
- **In your editor:** edit the file and run `make factory-sync`.

The first two show the changed lines first. When you agree, they write the file and the generated files together, keep your comments, and
refuse a value that breaks a rule. Keys without a form are changed in the text.

Commit what changed. CI compares the generated files with this file. The scripts read it when they run.

## product
| Key | Meaning |
|-----|---------|
| `name` | lower case; prefix of projects, folder under `code/`, name of the env folder |
| `title`, `description` | what people read |
| `package` | your web address, backwards. Names inside the code start with it: `com.acme` and the module `api` make `com.acme.api` |

## repository
| Key | Meaning |
|-----|---------|
| `owner`, `name`, `default_branch` | the repository on its host |
| `host` | where it lives: <!-- only: host.github -->`github`<!-- /only --><!-- only: host.github and host.gitlab -->, which is the default, or <!-- /only --><!-- only: host.gitlab -->`gitlab`<!-- /only -->; each is a [plugin](plugin-contract.md#hostsh) under `factory/plugins/hosts` |
| `address` | the address of a server of your own; empty means the public one <!-- line: host.gitlab --> |
| `approvers` | logins whose Approve or Merge releases, and who may start the agent; empty means the owner. An organization needs names here |

## agents
| Key | Meaning |
|-----|---------|
| `tools` | the ones your team uses; each is a [plugin](plugin-contract.md) under `factory/plugins/agents` |
| `ci_runner` | one of `tools`, or `none` |
| `bot_login` | the [release bot](../guide/github.md#the-release-bot), without `[bot]` <!-- line: host.github --> |
| `skill_packs` | the [skill packs](../guide/coding-agents.md#skill-packs) of every tool: folders of `factory/plugins/packs`. `make init` writes the ones you mark. Without the key it is those that fit your projects; `[]` is none |
| `connectors.<name>` | a [service agents reach](../guide/coding-agents.md#services-agents-reach), and who may do what there: `{ session: read, analyst: read }`. Each one is a [plugin](plugin-contract.md#connectors) under `factory/plugins/connectors` |
| `models.<tool>` | the model of a tool, unless a job or an agent names another, or the work is [easy](../guide/coding-agents.md#easy-work-cheaper-model); empty takes the default of the tool |
| `roles.<agent>` | one line for each agent of [the team](../guide/coding-agents.md#the-agent-team): `enabled`, and optionally `tool`, `server`, `model` or `<tool>: <model>` |
| `jobs.<job>` | what works on a [job in CI](../guide/coding-agents.md#in-ci): `tool`, `server`, `model`, `hard_model`, `max_usd`. `jobs.default` fills in `server`, `model` and `max_usd` |
| `servers.<name>` | a [model server of your own](../guide/coding-agents.md#a-model-of-your-own): `provider`, `address`, and `context` in tokens <!-- line: model.ollama --> |
| `history_days` | how many days the coding agents [keep conversations](../guide/coding-agents.md#how-long-conversations-stay) on each machine; 180 |
| `monthly_usd`, `prices.<model>` | a [limit for the month](../guide/coding-agents.md#what-it-costs), and the prices of models whose tool reports only tokens |

## registry
`provider` is where the images are stored. `image_prefix` is everything before the image name; for the registry of the Git host it may stay empty.
Each one is a [plugin](plugin-contract.md) under `factory/plugins/registries`.

## targets
A map from a name you choose to a place.

| Provider | Keys |
|----------|------|
| `kubernetes` | `auth` (`digitalocean` or `kubeconfig`), `cluster`, `namespace`, `domain`, `ingress_class`, `cluster_issuer` <!-- line: target.kubernetes --> |
| `railway` | `environment_id` <!-- line: target.railway --> |
| `coolify` | `url` <!-- line: target.coolify --> |

Each provider is a [plugin](plugin-contract.md) and says itself which keys it needs.

## projects
| Key | Meaning |
|-----|---------|
| `name`, `path`, `stack` | the stack is a key of `factory/stacks.yml` |
| `target` | a name under `targets`, or `none`<!-- only: stack.expo -->; mobile projects use `eas` on their own<!-- /only --> |
| `url` | public address, asked after a deploy |
| `service_id` | the id of the service at a provider that has one |
| `apps` | for a UI project: a list of `key`, with its own `target`, `url`, `service_id`, `health` and optional `name` <!-- line: stack.react --> |
| `model` | for `ai` and `requests`: who answers, `claude` by default; each is a [plugin](plugin-contract.md#providers-and-databases) <!-- line: stack.ai, stack.requests --> |
| `database` | for `ai` and `requests`: where it is kept, `postgres` by default <!-- line: stack.ai, stack.requests --> |
| `shares_with` | for a mobile project: the UI project whose kernel it is built from <!-- line: stack.expo --> |
| `package` | when it should differ from the product's |
| `critical` | path patterns in the project that make a pull request risky, such as `["*/order/*"]` |
| `open_to_requests` | `false` keeps the project away from the portal for business requests; the portal itself always is <!-- line: stack.requests --> |
| `test_wrapper` | a command in front of `go test` that starts what single tests need, such as a database |
| `single_replica` | `true` stops the old version before the new one starts on Kubernetes, for a program that must not run twice <!-- line: target.kubernetes --> |

Every key of `factory/stacks.yml` can be set on a project and wins there: `health`, `port`, `wave`, `test_files`, `logic`, `product_code`, `test_paths`, `version`.

## ci
The comments in the file explain each key. What you may want to change:

| Section | Decides |
|---------|---------|
| `runners`, `toolchains` | where jobs run and with which versions |
| `commits`, `branches` | names of commits and branches, and which branches belong to agents |
| `pull_requests` | time limits; `full_tests_on: high` runs every test on risky pull requests |
| `steps` | the [steps](plugin-contract.md#steps) of a pull request; add or remove a line. Without the list all of them run |
| `risk` | which paths make a pull request risky |
| `flows` | browser tests across projects: the project, the make target, and the paths that start them |
| `release` | the heading of the manual steps, the required checks, who is exempt, what a request branch may touch |
| `deploy`, `smoke`, `watch` | time limits, image platform, the severity that stops an image, how often an address is asked |
| `mobile` | the first share of devices an update reaches <!-- line: stack.expo --> |
| `repair`, `agent` | how often and how long the agent works, what it may never touch, and whether its runs are recorded |
| `retro` | whether an agent proposes the missing test or rule after a failure |
| `security` | refused commands, protected files, `code_scanning` |
| `review`, `digest` | limits |
| `dependabot` | `enabled` (off by default) and its schedule <!-- line: host.github --> |

Path patterns are shell patterns in which `*` also crosses folders.

Renaming a label or a required check here does not rename it on GitHub: open `make init-doctor` afterwards and run *Labels* or *Protect main*.

---

[Previous: Update from the scaffold](../guide/update.md) · [All documents](../README.md) · [Next: Defaults and alternatives](choices.md)
