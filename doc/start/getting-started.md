# Getting started

You need `git`, `make`, `jq` and Node.js 22.18 or newer (26 is what CI uses). The projects you pick add their own tool: JDK 25 with
Maven, Go, or Python 3.13. `make doctor` tells you what is missing. On Windows, use WSL.

## 1. Get your own copy

On GitHub choose **Use this template**, create your repository and clone it. Or without GitHub:

```bash
git clone --depth 1 https://github.com/ademilhann/monorepo-scaffold my-product
cd my-product && rm -rf .git && git init -b main
```

## 2. Run the wizard

```bash
make init
```

It asks for the product, its package name, the repository, the coding agents, where to deploy and which projects you want.
Enter takes the value in brackets, and most of those are found on your machine: the repository from the git remote, your
login from `gh`, the agents you have installed, the clusters `doctl` knows.

Then it writes `factory.yml`, creates every project under `code/<product>/` with your names in it, generates the
workflows, agent files and manifests, creates the files for local values, and installs the dependencies.

To run it without questions, put the same sections in a file: `make init CONFIG=answers.yml`.

```yaml
product: { name: shop, title: Corner Shop, description: Sells things, package: com.acme }
repository: { owner: acme, name: shop, approvers: [ada] }
agents: { tools: [claude], ci_runner: claude, superpowers: true }
targets:
  production: { provider: railway, environment_id: 00000000-0000-0000-0000-000000000000 }
projects:
  - { name: shop-api, stack: go, path: code/shop/shop-api, target: production }
  - { name: shop-ui, stack: react, path: code/shop/shop-ui, target: production, apps: [{ key: web }, { key: admin }] }
```

## 3. See it run

```bash
make dev
```

Every unit starts at once and prints its address. The UI shows the Hello World it got from the API.
For the mobile app run `make dev-<product>-mobile`.

## 4. Connect GitHub

Commit and push, then:

```bash
make factory-github
```

It creates the labels, protects the default branch, creates the environment and sends the secrets. Fill
`.<product>/deploy.env` first and it asks only for the rest. [GitHub](../guide/github.md) explains each part.

## 5. Finish the list

The wizard ends with what only you can do, for example creating a service at Railway. Then make
[your first change](first-change.md).
