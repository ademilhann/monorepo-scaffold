[Documentation](../README.md) / Guides

# Projects

A **project** is a folder with a Makefile. A **unit** is what gets released: a project, or one app of a UI project. Each unit
has its own version, release branch, address and deploy target.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  Shop["Corner Shop"]:::person --> Api["shop-api"]:::agent --> ApiUnit["released as<br/>shop-api"]:::machine
  Shop --> Ui["shop-ui"]:::agent --> Web["released as<br/>shop-ui-web"]:::machine
  Ui --> Admin["released as<br/>shop-ui-admin"]:::machine
```

The product is on the left, its projects in the middle, and what goes live on the right. A change in one app releases that app; a
change in what the apps share releases both.


## Add one
`make add-project` asks what it needs, creates it from its template and updates everything generated. `templates/` holds the
templates; they are real projects, so change them to change what the next project looks like.

## Add an app to a UI project
Copy `src/ui/<app>`, add `"<new>Version": "0.1.0"` to `package.json` and `- { key: <new> }` under `apps` in `factory.yml`, then
`make factory-sync && make env`. The kernel in `src/common` is shared by every app<!-- only: stack.expo --> and by the mobile app<!-- /only -->.

## Bring your own stack
Choose *Something else* in the wizard. You get the [make contract](../reference/make-contract.md) and a Dockerfile; replace the rest.
For a stack you use often, add an entry to `factory/stacks.yml`, a folder to `templates/` and a `factory/roles/reviewer-<stack>.md`.

## Move an existing project in
Copy it to `code/<product>/<name>`, give it the make contract, add it to `projects` in `factory.yml` with the closest stack,
override `logic`, `test_files`, `test_paths` and `health` where they differ, and run `make factory-sync`.

## Rename or remove
Rename the folder and its `name` and `path` in `factory.yml`, then `make factory-sync`. To remove one, delete both. <!-- only: target.kubernetes -->Its manifests
under `k8s/` are yours to delete. <!-- /only -->What runs at the provider is yours to delete.

## Where code goes
Every template brings its full package structure, and its `AGENTS.md` holds the tree, who may know whom, and a table that says where a new file goes. `CLAUDE.md`
only imports it, so all tools read the same rules. `make <project>-arch-check` tests the rings, the layers of a slice, and that the name of a file fits its folder.

- An API slice has `domain` (with `command/handler`, `repo`, `service`, `client`, `event`), `infrastructure`, `rest` (`controller`, `manager`, `dto`), `listener` and `job`. <!-- line: stack.kotlin, stack.go, stack.node, stack.python -->
- A UI has the shared kernel in `common` (models, use cases, data stores, view models) and one folder for each app with its `pages`. <!-- line: stack.react -->
- A mobile app has `ui/theme`, `hooks`, `components` and `features`, and takes use cases and view models from the kernel. <!-- line: stack.expo -->

The greeting shows the smallest version. A folder appears with its first file. The `new-…` skills are the recipes.

## What each template holds

| Stack | Rings | Dependencies |
|-------|-------|--------------|
| `kotlin` | tech, tool, cs, iam, modules, api, bff | Spring Web; ArchUnit for tests | <!-- line: stack.kotlin -->
| `go`, `node`, `python` | tech, tool, cs, iam, modules, api, bff | none at run time | <!-- line: stack.go, stack.node, stack.python -->
| `react` | core, domain, infra, ui, and one folder per app | React | <!-- line: stack.react -->
| `expo` | domain, infra, ui/components, ui/features, app | Expo, expo-router, expo-updates | <!-- line: stack.expo -->
| `ai` | request, account, store, agent, web, app | none in the server; React in the chat <!-- line: stack.ai --> |
| `requests` | request, account, store, agent, github, push, web, app | Claude SDK and pgx in the server; React in the screens. <!-- line: stack.requests --> |
| `custom` | yours | none |

---

[Previous: Local development](local-development.md) · [All documents](../README.md) · [Next: Coding agents](coding-agents.md)
