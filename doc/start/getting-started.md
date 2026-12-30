[Documentation](../README.md) / Start

# Getting started

Not a developer? The [tutorial](tutorial.md) goes the same way more slowly, in the browser.

## 1. Four programs

| Program | What it is for |
|---------|----------------|
| `git` | gets the copy and keeps the history |
| `make` | starts every command |
| `jq` | reads `factory.yml` in the scripts |
| Node.js 22.18 or newer (26 is what CI uses) | runs the factory itself |

```bash
brew install git make jq node        # Mac, with Homebrew
sudo apt-get install git make jq     # Ubuntu, Debian; Node.js from https://nodejs.org/en/download
winget install --exact --id Git.Git  # Windows, in PowerShell; the first .\make offers the other three
```

`make init` and `make panel` look for them before the first question and offer to install what is
missing. `make ready` does only that.

Everything else comes later, and only when your choice needs it. `make init-doctor` names it and can install most of it:

| Program | When |
|---------|------|
| the command of your coding agent | to work with it on this machine |
| `gh` | your code is on GitHub: signs in and creates the repository <!-- line: host.github --> |
| `gitleaks` | looks for keys before every commit; without it, CI still does |
| Docker | to build an image or release from this machine |
| JDK 25 and Maven | a Kotlin API <!-- line: stack.kotlin --> |
| Go | a Go API, the AI assistant or the request portal <!-- line: stack.go, stack.ai, stack.requests --> |
| Python 3.13 | a Python API <!-- line: stack.python --> |
| `kubectl` | it runs on Kubernetes <!-- line: target.kubernetes --> |

## 2. Get your own copy

On GitHub choose **Use this template**, create your repository and clone it. Or without GitHub:

```bash
git clone --depth 1 https://github.com/ademilhann/sf-scaffold my-product
cd my-product && rm -rf .git && git init -b main
```

On Windows, in PowerShell:

```powershell
git clone --depth 1 https://github.com/ademilhann/sf-scaffold my-product
cd my-product
Remove-Item -Recurse -Force .git
git init -b main
```

> [!TIP]
> **On Windows, write `.\make` wherever these pages say `make`**: `.\make init`, `.\make panel`. The file `make.cmd` finds the tools that come with Git for Windows
> and hands the command over, so WSL is not needed. A double click on `make.cmd` opens the panel. Inside WSL everything works as on Linux.

## 3. Run the wizard

```bash
make init
```

The first question is how much you want to decide:

- **Suggest everything** asks for the name, one sentence and what you want to build. The rest is filled in from what is found on your machine: the
  repository from the git remote, your login from `gh`, the agent you have installed.
- **Ask me everything** goes through the package name, the repository, the coding agents, where to deploy, each project and the [skills](../guide/coding-agents.md#skill-packs)
  of your agents. Under every question stands what the value is for and an example. Enter takes the suggestion.

Either way you see the whole choice before anything is created, and `make init-doctor` or `make settings` changes it later.

Then it creates everything: `factory.yml`, every project under `code/<product>/` with your names in it, the workflows, agent files and
manifests, and the files for local values. **Only what you chose comes in**: a tool you did not choose has no file, no document and no step. It waits packed in
`factory/shelf.json.gz`, and arrives when you choose it later.

After that it goes on with what is left. What needs nothing from you, it does alone and says so: the dependencies<!-- only: host.github -->, GitHub Actions, the labels and the
environment on GitHub<!-- /only -->. The rest comes one step at a time.

**Stop whenever you like** with Ctrl-C. Every answer is saved at once, and `make init` goes on at the question where you stopped.

To run it without questions, put the same sections in a file: `make init CONFIG=answers.yml`.

```yaml
product: { name: shop, title: Corner Shop, description: Sells things, package: com.acme }
repository: { owner: acme, name: shop, approvers: [ada] }
agents: { tools: [claude], ci_runner: claude }
targets:
  production: { provider: railway, environment_id: 00000000-0000-0000-0000-000000000000 } # line: target.railway
  production: { provider: coolify, url: "https://cool.example.com" } # line: target.coolify and not target.railway
  production: { provider: kubernetes, cluster: my-cluster, domain: example.com } # line: target.kubernetes and not target.railway and not target.coolify
projects:
  - { name: shop-api, stack: go, path: code/shop/shop-api, target: production }
  - { name: shop-ui, stack: react, path: code/shop/shop-ui, target: production, apps: [{ key: web }, { key: admin }] }
```

## 4. See it run

```bash
make dev
```

Every unit starts at once and prints its address. The UI shows the Hello World it got from the API.
<!-- only: stack.expo -->
For the mobile app run `make dev-<product>-mobile`.
<!-- /only -->

## 5. Set up the rest

```bash
make init-doctor
```

![The list of make init-doctor](../images/init-doctor.png)

Green is done, red is missing, yellow is optional. Choose a line and press Enter: it explains the step, does it with you and looks again.
Nothing here is a tick you set yourself; the list looks at your machine, at your Git host and at the places where your product runs.

| Group | What it does with you |
|-------|-----------------------|
| Your product | the answers of `make init`; add a project, a place or an agent later |
| This computer | installs missing tools with Homebrew, apt or npm, the dependencies and the git hooks |
| <!-- only: host.github -->[GitHub](../guide/github.md)<!-- /only --><!-- only: host.github and host.gitlab --> or <!-- /only --><!-- only: host.gitlab -->[GitLab](../guide/gitlab.md)<!-- /only --> | signs in, creates the repository, labels and environment, creates the release bot in your browser, and gets each token: it opens the filled-in page, tries the token out and stores it as a secret |
| Where it runs | connects and prepares the cluster, shows or creates the DNS records, creates the services, sends the settings of each unit |
| Mobile | signs in to Expo, links the project, sets the address of the API, starts the first store build | <!-- line: stack.expo -->
| Finish | <!-- only: agent.codex -->the hooks in Codex, <!-- /only -->a license, the first commit and push, and the rules of the main branch |

It asks before it changes anything outside this folder, never shows a token, and never deploys: the first release starts when you approve
a pull request. What stays yours is what only a person can do in a browser: sign in, press *Create*, copy a token.

`make init-doctor LIST=1` prints the list and ends with an error while something red is left.

### The same in your browser

```bash
make panel
```

![The overview of the panel: what is done, what is open, and a button for each step](../images/panel.png)

It opens a page that does what the terminal does, with the same steps behind it. Start with it instead of `make init`, or come back later:

| Part | What you do there |
|------|-------------------|
| Overview | answer the questions of `make init`, work through the list of `make init-doctor`, start the product, send your changes, add a project, run `make apply` |
| Commands | everything else `make help` lists, one button each: test, review, update, look at costs, release by hand |
| Settings | every setting of `factory.yml` with what it does, what is possible and what is usual |
| factory.yml | the whole text; click a line, and its explanation appears |

![A group of settings, each with what it does, what is possible and what is usual](../images/panel-settings.png)

- **You see it first.** *Review and save* shows the lines that change in `factory.yml` and which generated files follow. Only then it writes. **Send my changes** (`make send`) commits and pushes, and opens a pull request when the main branch is protected.
- **Switch whenever you like.** Terminal and panel write the same files. When the file changed in the meantime, the panel says so instead of overwriting it.
- **Only you reach it.** It listens on this machine alone, and the address holds a key that is new at every start. Don't pass the address on. Ctrl-C stops it.
- **Some steps need a terminal:** <!-- only: stack.expo -->linking the Expo project, the first store build, and <!-- /only -->a command that asks for a password. The panel names the command.

`make panel PORT=4321` picks the port, `OPEN=no` only prints the address. Without a browser, `make settings` changes the same settings in the terminal.

### Everything at once

```bash
git add --all && git commit -m "chore: set up the repository"
make plan     # shows what is going to happen
make apply    # does it
```

<!-- only: host.gitlab -->
On GitLab it needs [one token](../guide/gitlab.md#set-it-up).
<!-- /only -->

It creates the repository (private), the labels, the environment and the rules of the main branch, sends the tokens you wrote into
`.<product>/<!-- only: host.github -->github.env<!-- /only --><!-- only: host.github and host.gitlab -->` or `<!-- /only --><!-- only: host.gitlab -->gitlab.env<!-- /only -->` and `.<product>/deploy.env`, and pushes the main branch the first time. It shows the whole list and asks once;
`YES=1` answers for you, for example in a script. It never deploys and never shows a token, and a second run does only what is still missing.
What only a person can do, like the release bot, stays in the list of `make init-doctor`. Together with `make init CONFIG=answers.yml` a
product is set up from files alone.

### Plan and apply, whenever factory.yml changes

`factory.yml` describes the product, and `make plan` compares it with what is really there: the generated files, the repository and the
services your product runs on. `+` is created, `~` is changed back to what the file says, `-` is a generated file that goes away. Below that stands
what only you can do, what your plan at the Git host does not offer, and secrets nothing needs any more.

- `make plan` changes nothing. `make apply` shows the same list, asks once and does it.
- Nothing outside this folder is ever deleted: a secret, a service or a label you no longer need is named, and you decide.
- No state is stored. Each run looks again, so it does not matter who changed what, or where.
- A service needs its token in `.<product>/deploy.env`. Its id is written into `factory.yml`, so commit and run `make apply` again: the first push waits for that commit.

Then make [your first change](first-change.md).

---

[Previous: Tutorial: a bakery goes online](tutorial.md) · [All documents](../README.md) · [Next: Your first change](first-change.md)
