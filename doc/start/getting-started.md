[Documentation](../README.md) / Start

# Getting started

You need `git`, `make`, `jq` and Node.js 22.18 or newer (26 is what CI uses). The projects you pick add their own tool: JDK 25 with
Maven, Go, or Python 3.13. `make doctor` tells you what is missing. On Windows, use WSL.

## 1. Get your own copy

On GitHub choose **Use this template**, create your repository and clone it. Or without GitHub:

```bash
git clone --depth 1 https://github.com/ademilhann/sf-scaffold my-product
cd my-product && rm -rf .git && git init -b main
```

## 2. Run the wizard

```bash
make init
```

It asks for the product, its package name, the repository, the coding agents, where to deploy and which projects you want. Under every
question stands what the value is for, where it shows up and an example. Enter takes the suggestion, and most of those are found on your
machine: the repository from the git remote, your login from `gh`, the agents you have installed, the clusters `doctl` knows.

Then it creates everything: `factory.yml`, every project under `code/<product>/` with your names in it, the workflows, agent files and
manifests, and the files for local values. After that it goes on with what is left, one step at a time.

**Stop whenever you like** with Ctrl-C. Every answer is saved at once, and `make init` goes on at the question where you stopped.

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

## 4. Set up the rest

```bash
make init-doctor
```

![The list of make init-doctor](../images/init-doctor.png)

Green is done, red is missing, yellow is optional. Choose a line and press Enter: it explains the step, does it with you and looks again.
Nothing here is a tick you set yourself; the list looks at your machine, at GitHub, at your cluster and at Expo.

| Group | What it does with you |
|-------|-----------------------|
| Your product | the answers of `make init`; add a project, a place or an agent later |
| This computer | installs missing tools with Homebrew, apt or npm, the dependencies and the git hooks |
| GitHub | signs in, creates the repository, labels and environment, creates the release bot in your browser, and gets each token: it opens the filled-in page, tries the token out and stores it as a secret |
| Where it runs | connects and prepares the cluster, shows or creates the DNS records, creates the services at Railway and Coolify, sends the settings of each unit |
| Mobile | signs in to Expo, links the project, sets the address of the API, starts the first store build |
| Finish | Superpowers in Codex and Cursor, a license, the first commit and push, and the rules of the main branch |

It asks before it changes anything outside this folder, never shows a token, and never deploys: the first release starts when you approve
a pull request. What stays yours is what only a person can do in a browser: sign in, press *Create*, copy a token.

`make init-doctor LIST=1` prints the list and ends with an error while something red is left.

### All of GitHub at once

```bash
git add --all && git commit -m "chore: set up the repository"
make init-apply
```

It creates the repository (private), the labels, the environment and the rules of the main branch, sends the tokens you wrote into
`.<product>/github.env` and `.<product>/deploy.env`, and pushes the main branch the first time. It shows the whole list and asks once;
`YES=1` answers for you, for example in a script. It never deploys and never shows a token, and a second run does only what is still missing.
What only a person can do, like the release bot, stays in the list of `make init-doctor`. Together with `make init CONFIG=answers.yml` a
product is set up from files alone.

Then make [your first change](first-change.md).

---

[Previous: What a software factory is](software-factory.md) · [All documents](../README.md) · [Next: Your first change](first-change.md)
