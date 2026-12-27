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
`make factory-sync && make env`. The kernel in `src/common` is shared by every app and by the mobile app.

## Bring your own stack
Choose *Something else* in the wizard. You get the [make contract](../reference/make-contract.md) and a Dockerfile; replace the rest.
For a stack you use often, add an entry to `factory/stacks.yml`, a folder to `templates/` and a `factory/roles/reviewer-<stack>.md`.

## Move an existing project in
Copy it to `code/<product>/<name>`, give it the make contract, add it to `projects` in `factory.yml` with the closest stack,
override `logic`, `test_files`, `test_paths` and `health` where they differ, and run `make factory-sync`.

## Rename or remove
Rename the folder and its `name` and `path` in `factory.yml`, then `make factory-sync`. To remove one, delete both. Its manifests
under `k8s/` and what runs at the provider are yours to delete.

## What each template holds

| Stack | Rings | Dependencies |
|-------|-------|--------------|
| `kotlin` | tech, tool, cs, iam, modules, api, bff | Spring Web; ArchUnit for tests |
| `go`, `node`, `python` | the same | none at run time |
| `react` | core, domain, infra, ui, and one folder per app | React |
| `expo` | domain, infra, ui/kit, ui/features, app | Expo, expo-router, expo-updates |
| `ai` | request, account, store, agent, web, app | none in the server; React in the chat |
| `requests` | request, account, store, agent, github, push, web, app | Claude SDK and pgx in the server; React in the screens. See [Business requests](business-requests.md) |
| `custom` | yours | none |

---

[Previous: Local development](local-development.md) · [All documents](../README.md) · [Next: Coding agents](coding-agents.md)
