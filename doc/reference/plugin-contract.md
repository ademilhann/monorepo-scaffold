[Documentation](../README.md) / Reference

# Plugin contract

A technology the factory works with is a folder: `factory/plugins/<kind>s/<name>/`. The rest of the factory reads the folder and does not know the name.
Add the folder and the technology is there, delete it and it is gone.

| Kind | Folder | Is | Script |
|------|--------|----|--------|
| `target` | `targets` | the place a unit is deployed to | `driver.sh` |
| `registry` | `registries` | where the images live | `registry.sh` |
| `agent` | `agents` | the coding agent people and CI use | `agent.sh` |
| `model` | `models` | the server an agent gets its model from | `model.sh` |
| `host` | `hosts` | where the repository lives, and what runs its pipelines | `host.sh` |
| `step` | `steps` | one check or service of a pull request | `run.sh` |
| `provider` | `providers` | who answers in the AI assistant and the request portal | none |
| `database` | `databases` | where those two keep their data | none |
| `connector` | `connectors` | a service agents look things up in, like Jira | none |
| `pack` | `packs` | skills for every coding agent, kept by somebody else | none |

Every command that reads `factory.yml` checks the plugins first. One that breaks the contract stops it with a message that names the plugin.

## plugin.yml

```yaml
contract: 1
kind: target
name: cloudhost
title: Cloudhost

settings:
  environment_id: { required: true }

secrets:
  - name: CLOUDHOST_TOKEN
    title: Cloudhost token
    purpose: project token of the production environment
    page: https://cloudhost.example/dashboard
    how: Open the project, then Settings, Tokens. Choose the production environment and press Create.
```

| Key | Meaning |
|-----|---------|
| `contract` | the version of this contract, `1` |
| `kind`, `name` | the kind, and the name of the folder: lower case letters, digits and underscores, and the `provider` people write in `factory.yml` |
| `title` | what the wizard shows |
| `settings.<key>` | a key of the target in `factory.yml`; `required`, `values` (the only ones allowed), `default`, and `example` for the wizard |
| `secrets[].name`, `purpose` | the secret, and what it is for |
| `secrets[].title`, `page`, `how` | what `make init-doctor` shows; `{key}` in `page` is filled with the setting |
| `secrets[].when` | needed only when the settings have these values |
| `secrets[].used_by` | `setup` when the action `setup-deploy` signs in with it; otherwise the driver finds it in its environment |
| `secrets[].multiline`, `only_in_ci`, `only_on_machine` | it is a file; a release by hand does not need it; CI does not need it |
| `secrets[].made_here` | a step of the host makes it, so nobody is asked for it |

## driver.sh

Sourced by `scripts/deploy/driver.sh`. It defines four functions, each with the name of the plugin in front:

| Function | Gets | Must do |
|----------|------|---------|
| `<name>_apply` | unit, image, version | deploy, and return only when the new version runs or failed |
| `<name>_snapshot` | unit | print the live version on one line without `;`, the image last; `none` when there is none |
| `<name>_restore` | unit, a line `snapshot` printed | go back to it and wait |
| `<name>_undo` | unit | go back to the version before the live one and wait |

A failure is an exit code other than zero and a line on standard error. Only `snapshot` prints on standard output. `unit`, `target_setting`, `$NOT_DEPLOYED`,
`$ROLLOUT_TIMEOUT` and `$POLL_SECONDS` are there to use. Give every other function the name in front as well, because all drivers are loaded together.

## registry.sh

`<name>_user` and `<name>_password` print the login. They get `push` when a release sends an image, and `pull` when a cluster will keep the login, so a token
that ends with the job must not be printed for `pull`. The setting `image_prefix` is everything before the name of an image; give it a `default` with `{owner}`
and `{name}`, or make it `required`.

## agent.sh

Sourced by `scripts/agent/run.sh`. The prompt is a file.

| Function | Gets | Must do |
|----------|------|---------|
| `<name>_ask` | seconds, prompt | read only, print the answer, stop after the seconds (`run_with_timeout`) |
| `<name>_work` | access, prompt, output folder, turns | do the work; access is `analyse`, `repair` or `develop` |

`agent_model` prints the model to use, for the job or agent at hand. `$AGENT_OPTIONS` holds what a model server adds to the command.

The manifest of an agent has more keys: `command`, `default_model`, `light_model` (for easy work), `mention` (what starts it in a comment), `install` (the lines that install it in CI),
`npm` (its package, so that `make init-doctor` can install it), `folder` (where its files go), `gates` (its files that decide what an agent may do; a change to them is risky), `trust` (a step only a person can do, like trusting hooks), `stops_at_cost` and `trims_history` (whether those settings are offered),
`secrets[].env` (the variable its command reads) and `traces`, by which the wizard finds it on a machine. `files.mjs` is required here: `files(context, { root, roles })`
returns the generated agent files; `skillFiles` in `factory/lib/agent-parts.mjs` brings the skills of the factory and of the chosen packs, and `serverFile` and `serverSettings` their MCP servers. A `github.yml` is optional and holds the steps of the vendor's own action; without it CI runs `<name>_work`.

## model.sh

`<name>_connect` gets the agent, the address, the name of the model and its context window, which may be empty. It sets the environment or `$AGENT_OPTIONS`, so that the agent talks to that server.
`agents` in the manifest lists the agents it can serve.

## Providers and databases

These two only describe a choice: the wizard offers it, and `make init-doctor` asks for its values and sends them to the unit. The code that talks to it is in the
templates, `internal/agent/provider.go` of `ai` and `internal/chat` and `internal/database` of `requests`, so a new one needs an entry there too.

| Key | Meaning |
|-----|---------|
| `help` | one line next to the title in the wizard |
| `values[]` of a provider | `name`, `help`, `example`, `secret`; `needed` when nothing works without it, `optional` when most people leave it empty |
| `builds_itself` of a provider | it writes the code of a business request on a machine of its own. Without it the agent in CI does, and the workflow `build-request.yml` appears |
| `address` of a database | the `example` and the `how` people see when they are asked for `DATABASE_URL` |
| `test_service` of a database | `address`, and optionally `image`, `alias` and `variables`: what a job of the pipeline starts next to the tests |

## Connectors
A connector is the remote MCP server of a service. The factory writes it into the settings of every coding agent, for those `agents.connectors` names.

```yaml
contract: 1
kind: connector
name: tickets
title: Tickets
help: "what customers wrote to us"
usual: [session, analyst]

url: "https://mcp.tickets.example/mcp"
token: TICKETS_TOKEN
read:
  tools: [find_ticket, read_ticket]
write:
  tools: [answer_ticket]
```

| Key | Meaning |
|-----|---------|
| `url` | the address of the server, `https` and without a user name or a password |
| `read` | how it only reads: a `url` of its own that offers nothing else, or the `tools` that read. One of the two is needed |
| `write` | what comes on top: a `url`, `tools`, or `{}` for everything the server offers. Without the key the connector only reads |
| `usual` | who may read when somebody marks it in the wizard; `session` without it |
| `token` | the name of an environment variable, for a server without a sign-in in the browser. It is sent as a bearer token. The value never goes into the repository |
| `client_id`, `callback_port` | for a service that lets in only apps it knows: the id for each tool. A tool without one does not get the connector |

Leave a tool that deletes, merges or deploys out of `write`.

## host.sh

Sourced by `scripts/host/host.sh`. The scripts under `scripts/ci` decide, and they know no Git host: they call `host <action>`, which runs `<name>_<action>` of the
host named by `repository.host`. An answer has the shape GitHub gives, so the rules are written once.

| Action | Gets | Must print or do |
|--------|------|------------------|
| `pull` | number | JSON: `number`, `state` (`open` or `closed`), `merged`, `merged_by.login`, `merge_commit_sha`, `body`, `user.login`, and `base` and `head` with `ref`, `sha`, `repo.full_name` |
| `reviews` | number | a JSON list in order: `state` (`APPROVED`, `CHANGES_REQUESTED`, `DISMISSED`, `COMMENTED`), `commit_id`, `user.login`. An approval names the commit it was given for |
| `files` | number | a JSON list: `filename`, `previous_filename` |
| `checks` | number | `statusCheckRollup`: a list of `{__typename: "StatusContext", context, state}` or `{__typename: "CheckRun", name, workflowName, status, conclusion}` |
| `commits` | number | the title and the messages of the commits, one line each |
| `message_of` | commit | its message |
| `pull_name`, `head_ref` | number | how a text names it, like `#7`; the ref that holds its head |
| `comment`, `describe` | number, file | write a comment, replace the description |
| `comments`, `labels` | number | the texts of the comments, the names of the labels |
| `label`, `unlabel` | number, label | add it, take it away; a missing label is no error |
| `merge` | number, commit | merge exactly this commit into one, or fail |
| `recorded` | commit, name | the text of a green result, nothing when there is none. `full-suites` names the tests that passed, as `tested-suites.sh` prints them |
| `locks` | label | a JSON list of the open issues: `number`, `title`, `body`, `url` |
| `open_lock`, `comment_lock` | label, title, file; number, file | open an issue and print `{number, url}`; comment on it |
| `pull_of_branch`, `open_pull` | branch; branch, title, file | the address of the open pull request, or nothing; open one, ask the approvers, print the address |
| `start_release` | number, round | run the gate again, for a wait that is longer than one job |
| `run_url` | | the address of the running pipeline |

`setup.mjs` is what `make init-doctor`, `make plan` and `make apply` use. Every function gets the session or the `config`, and `read` finds out what is there:

| Export | Does |
|--------|------|
| `read(config, memory)` | what is there: `login`, `isThere`, `isPrivate`, `secrets` (a set of names), `labels` (name to `color description`), `hasRules`, `doRulesDiffer`, `areRulesPaid`, `bot`, and what its own steps look at |
| `signIn(session)`, `signInStatus(host)`, `SIGN_IN_NEEDS` | signs in, says whether it is, and the steps that come before |
| `createRepository(session, visibility)`, `sendLabel(session, label, { isKnown })`, `sendSecret(session, name, value)`, `sendRules(session)` | write one thing |
| `openRequest(session, { base, branch, title, body })`, `licenseText(kind, config, memory)` | open a pull request; the text of a license, or nothing |
| `gitEnvironment(config, memory)` | the environment `git push` needs to sign in |
| `steps(facts)` | what only this host has. One with `isOutOfReach` is shown under *Not possible here* |
| `tokenChecks`, `VISIBILITY_HELP`, `PAID_RULES` | see [setup.mjs](#setupmjs) of a target; two sentences for people |

`plugin.yml` of a host also has `called` (its short name), `registry` (the one the wizard proposes), `files_in` (the folder of its generated files), `group`, `agent_work` and `tokens_note`, which people read.

`files.mjs` exports `filesOf({ root, config, context, folder, render, notice, list })`, which returns the pipeline files as pairs of path and text. What lies under `files/` is
copied with its values filled in. A pipeline that calls `scripts/ci/pr-results.sh checks` needs one more action, `record`: commit, `success` or `failure`, name, text. Approval is never left to the host: the gate reads the reviews itself.

## Steps

A step runs when its name stands under `ci.steps` in `factory.yml`. Take the line out and it is gone. The secret scan, the tests, the check of the generated
files, the release plan and the approval of a person are not steps, so nobody can take them out by accident.

```yaml
contract: 1
kind: step
name: size
title: Say how big the change is

stage: summary
blocks: false
needs: []
writes: [comment]
```

| Key | Values |
|-----|--------|
| `stage` | `pull_request`: once, before the projects. `project`: once for each changed project, after its tests. `summary`: once, after the verdict |
| `blocks` | `true`: a `fail` turns the pull request red. `false`: it only warns |
| `needs` | `agent`: the command of the agent and its key. `description`, `comments`: the text and the comments of the pull request |
| `writes` | `comment`: a new comment. `description`: a block of its own on top of the description |
| `once` | `true`: not again when its comment is there |
| `light` | `true`: easy work for an agent, so it gets the light model of the tool |
| `role` | optional; the agent that does the work, like `security`. Turned off in `agents.roles`, the step does not run |
| `rules` | `base`: the script and the rules come from the main branch, so that a pull request cannot loosen what judges it. Only in `pull_request` |

`run.sh` is a program of its own, not a function. It finds two files:

- `$STEP_INPUT`, JSON to read: `contract`, `stage`, `base`, `base_ref`, `head`, `branch`, `number`, `risk`, `project.name`, `project.path`, and `description` and
  `comments` as paths of files.
- `$STEP_OUTPUT`, JSON to write: `verdict` (`pass`, `warn` or `fail`), `message`, and the texts it `writes`.

```bash
. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"

lines="$(git diff "$(input .base)...$(input .head)" | wc -l)"
answer pass "" comment "This change has ${lines} lines."
```

A step never gets the token of the Git host. It says what it wants to write, and the factory writes it when `plugin.yml` declares it. An answer without a
verdict, or with a text nobody declared, breaks the contract and counts as `fail`. Settings live in a section of its own, `ci.<name>`; `factory .ci.<name>.<key>` reads them.

## skills

A pack has no script. Its folder `skills` holds one folder per skill with a `SKILL.md`, and the files that skill needs.

| Key of `plugin.yml` | Meaning |
|---------------------|---------|
| `help` | one line on what it brings; the wizard shows it |
| `fits` | optional; `all`, or a list of stacks like `[react, ai]`. The wizard marks the pack when one of them is chosen. Without it nobody gets the pack unasked |
| `start` | optional; the skill every session starts with |
| `servers.<name>` | optional; an MCP server the skills need: `command`, `args`, `env`. Lower case letters, digits and dashes. Fix the version of what it starts |
| `source` | written by `make skill-pack`: `address`, `ref`, `commit` and `folder` it came from, and `only`, the skills that were taken. `address: local` was a folder on somebody's machine |

The agent decides where the skills go, so a pack knows no agent and an agent knows no pack. A skill with the name of one of the factory, a link instead of a file, and two packs with the same skill or server are refused.
`make skill-pack` never takes a server from the repository it copies, because a server is a program that starts by itself. An update keeps the ones you wrote; raise their version yourself.
The keys `allowed-tools` and `hooks` in the head of a skill are left out of the files of the agents, so a pack cannot give itself permissions.
`<pack>:<skill>` in the texts becomes `<skill>`, because that is its name here.

## setup.mjs

Only for a target. What the wizard needs:

| Export | Does |
|--------|------|
| `ask(prompt, machine, product, vault)` | asks for the settings and returns the target for `factory.yml` |
| `steps(facts)` | the steps `make init-doctor` shows; `serviceSteps` in `factory/lib/steps/services.mjs` makes the usual one |
| `sendValues(session, unit, values)` | sends the runtime values of a unit |
| `tokenChecks` | per secret a function that throws when the provider refuses it; may be empty |
| `PREPARED_BY` | the id of the step that has to be done before values can be sent |

## files.mjs

For an agent and a host see above. Optional for a target: `files(config)` returns paths and texts that are created once and belong to the product from then on.

## Try it

`make factory-check` tells whether the contract is kept. `scripts/deploy/tests/driver.test.sh` shows how a driver is tested against a stand-in of its API, `scripts/ci/tests/step.test.sh` how a step is, and `scripts/ci/tests/gate.test.sh` runs the release gate on a host made of paper.
A plugin runs in the release and sees its secrets, so read one from somebody else before you copy it in.

---

[Previous: Make contract](make-contract.md) · [All documents](../README.md) · [Next: Workflows](workflows.md)
