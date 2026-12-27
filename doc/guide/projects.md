# Projects

A **project** is a folder with a Makefile. A **unit** is what gets released: a project, or one app of a UI project. Each unit
has its own version, release branch, address and deploy target.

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
