[Documentation](../README.md) / Reference

# factory.yml

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  File["factory.yml"]:::person -- "make factory-sync" --> Made["Workflows, agent files,<br/>make targets"]:::machine
  File -- "read when they run" --> Scripts["Scripts"]:::machine
```

After an edit run `make factory-sync` and commit what changed. CI compares the generated files with this file. The scripts read it when they run.

## product
| Key | Meaning |
|-----|---------|
| `name` | lower case; prefix of projects, folder under `code/` and `k8s/`, name of the env folder |
| `title`, `description` | what people read |
| `package` | root of every Kotlin package and mobile bundle id: `com.acme` and the module `api` make `com.acme.api` |

## repository
| Key | Meaning |
|-----|---------|
| `owner`, `name`, `default_branch` | the repository on GitHub |
| `approvers` | logins whose Approve or Merge releases, and who may start the agent; empty means the owner. An organization needs names here |

## agents
| Key | Meaning |
|-----|---------|
| `tools` | any of `claude`, `codex`, `cursor` |
| `ci_runner` | one of `tools`, or `none` |
| `bot_login` | the [release bot](../guide/github.md#the-release-bot), without `[bot]` |
| `superpowers` | [Superpowers](../guide/coding-agents.md#superpowers) |
| `models.<tool>` | the model of the agents; empty takes the default of the tool |

## registry
`provider` is `ghcr`, `digitalocean` or `custom`. `image_prefix` is everything before the image name; for `ghcr` it may stay empty.

## targets
A map from a name you choose to a place.

| Provider | Keys |
|----------|------|
| `kubernetes` | `auth` (`digitalocean` or `kubeconfig`), `cluster`, `namespace`, `domain`, `ingress_class`, `cluster_issuer` |
| `railway` | `environment_id` |
| `coolify` | `url` |

## projects
| Key | Meaning |
|-----|---------|
| `name`, `path`, `stack` | the stack is a key of `factory/stacks.yml` |
| `target` | a name under `targets`, or `none`; mobile projects use `eas` on their own |
| `url` | public address, asked after a deploy |
| `service_id` | the service at Railway or the application at Coolify |
| `apps` | for a UI project: a list of `key`, with its own `target`, `url`, `service_id`, `health` and optional `name` |
| `shares_with` | for a mobile project: the UI project whose kernel it is built from |
| `package` | when it should differ from the product's |
| `critical` | path patterns in the project that make a pull request risky, such as `["*/order/*"]` |
| `open_to_requests` | `false` keeps the project away from the [request portal](../guide/business-requests.md); the portal itself always is |
| `test_wrapper` | a command in front of `go test` that starts what single tests need, such as a database |
| `single_replica` | `true` stops the old version before the new one starts on Kubernetes, for a program that must not run twice |

Every key of `factory/stacks.yml` can be set on a project and wins there: `health`, `port`, `wave`, `test_files`, `logic`, `product_code`, `test_paths`, `version`.

## ci
The comments in the file explain each key. What you may want to change:

| Section | Decides |
|---------|---------|
| `runners`, `toolchains` | where jobs run and with which versions |
| `commits`, `branches` | names of commits and branches, and which branches belong to agents |
| `pull_requests` | time limits; `full_tests_on: high` runs every test on risky pull requests; `red_proof`, `test_guard` and `digest` can be turned off |
| `risk` | which paths make a pull request risky |
| `flows` | browser tests across projects: the project, the make target, and the paths that start them |
| `release` | the heading of the manual steps, the required checks, who is exempt, what a request branch may touch |
| `deploy`, `smoke`, `watch` | time limits, image platform, the severity that stops an image, how often an address is asked |
| `mobile` | the first share of devices an update reaches |
| `repair`, `agent` | how often and how long the agent works, and what it may never touch |
| `security` | refused commands, protected files, `code_scanning` |
| `review`, `digest` | limits |
| `dependabot` | `enabled` (off by default) and its schedule |

Path patterns are shell patterns in which `*` also crosses folders.

Renaming a label or a required check here does not rename it on GitHub: open `make init-doctor` afterwards and run *Labels* or *Protect main*.

---

[Previous: Update from the scaffold](../guide/update.md) · [All documents](../README.md) · [Next: Make contract](make-contract.md)
