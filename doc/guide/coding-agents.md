[Documentation](../README.md) / Guides

# Coding agents

`agents.tools` in `factory.yml` names the ones you use. The content is written once and generated for each tool, so the
rules do not depend on who holds the keyboard:

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  Source["factory.yml<br/>roles, skills and skill packs"]:::person --> Sync["make factory-sync"]:::machine
  Sync --> Claude["Claude Code"]:::agent %% line: agent.claude
  Sync --> Codex["Codex"]:::agent %% line: agent.codex
  Sync --> Cursor["Cursor"]:::agent %% line: agent.cursor
  Sync --> Gemini["Gemini CLI"]:::agent %% line: agent.gemini
```


| Tool | Agents | Skills | Servers of skill packs | Guards |
|------|--------|--------|------------------------|--------|
| Claude Code | `.claude/agents` | `.claude/skills` | `.mcp.json` | `.claude/settings.json` <!-- line: agent.claude --> |
| Codex | `.codex/agents` | `.agents/skills` | `.codex/config.toml` | `.codex/hooks.json` <!-- line: agent.codex --> |
| Cursor | `.cursor/agents` | `.agents/skills` | `.cursor/mcp.json` | `.cursor/hooks.json` <!-- line: agent.cursor --> |
| Gemini CLI | `.gemini/agents` | `.agents/skills` | `.gemini/settings.json` | `.gemini/settings.json` <!-- line: agent.gemini --> |

All of them read the rules in `AGENTS.md`.

Change `factory/roles/` or `factory/skills/`, run `make factory-sync`, commit both. To add a tool, add its name to
`agents.tools` and sync. The wizard suggests one tool: the one it runs in, or else the first it finds on your machine.
What you do not choose does not come along: its code, its files and its part of these pages stay out of the repository until you add it.

## The agent team
`analyst` → `planner` → `architect` → you write the code → `verifier` → `security` → `challenger` → `release`, with one reviewer per project. The
`agent-team` skill runs them; [decision rules](../agent-team/decision-rules.md) say when they ask. Their texts are ready in `factory/roles`; change them there.

Each one has its own line in `factory.yml`:

```yaml
agents:
  tools: [<tool>, <other tool>]     # one, or several side by side
  roles:
    planner:  { enabled: true }
    analyst:  { enabled: true, claude: claude-haiku-5-5 } # line: agent.claude
    security: { enabled: true, tool: <other tool> }
    reviewer: { enabled: true, tool: <tool>, model: <model> }
    shop-api-reviewer: { enabled: false }
```

| You write | It means |
|-----------|----------|
| `enabled: false` | the agent is gone from every tool, from `make review` and from CI |
| `<tool>: <model>` | this model, whenever that tool runs the agent |
| `tool`, `model` | always this tool and model, whichever tool you are working in |
| `server`, `model` | a model on a server of your own |
| `reviewer` | the reviewers of all projects; `<project>-reviewer` sets a single one |

**It looks at the running program.** Tests can pass while the program does not start. So the `verifier` also runs `make try-<unit>`: it starts the unit on a free port, asks
the changed addresses, opens a page in Chrome, reads its text and its console, takes a picture, and stops everything again. You can use it too; the skill `run-and-check` and
[Local development](local-development.md#try-one) show how.<!-- only: agent.codex --> In a session of its own Codex works in a sandbox without a network, so it may not be able to start a unit there and says so.<!-- /only -->

**A second agent doubts the first.** When the review or the security agent reports a Blocker or a Major, the `challenger` tries to prove it wrong by running the code. A finding
is dropped only with a proof, and a refuted Blocker still stands in the pull request. It works only when there is such a finding, so most changes cost nothing more.
`make review` asks it about every finding that would stop the push. There it can read but not run. In CI the security review is not challenged: it warns and never blocks.

**The pull request says where to look.** *Attention* starts with the change that is hardest to undo, *Decisions* lists what the agents decided without asking, and *Tests* also names
what nobody checked.

**Other eyes.** With another `tool` on `security`, one tool writes the code and the other looks for holes in it. The agent then works in a session of its own, which
sees the change and not the conversation that led to it. When you work in that tool already, it is an ordinary agent of it. The command of the other tool has to be installed
and signed in on your machine; if it is not, the agent reports that nobody looked. Use the same tool and model everywhere if you prefer one bill.

**Security.** The `security` agent reads a change the way an attacker would: access, input, secrets, dependencies, rights of the pipeline. It is part of the
team, of `make review`, and of every pull request as the [step](../reference/plugin-contract.md#steps) `security_review`. On a pull request it writes a comment and never blocks. `make review` stops at a Blocker.

## Clean up
Every review looks at one change, so what is already there grows old unseen. Tell your agent `clean up <project>`: the skill `clean-up` looks through whole projects for code
nobody needs, tests that prove nothing and tests that fail by chance. The `challenger` tries to prove each finding wrong. You then get a table with numbers,
and only the ones you name are removed, one commit each. A test that fails by chance is repaired and not removed. Nothing starts it by itself.

## How long conversations stay
Coding agents delete a conversation after a while, often after 30 days. With `agents.history_days` in `factory.yml` it stays for 180, so you can
still ask an agent why something was built the way it is. The conversations are plain text, stay on the machine of each person and may hold
what was shown in them, so choose fewer days when your rules ask for it. <!-- only: agent.codex -->Codex has no such setting. <!-- /only --><!-- only: agent.cursor -->Cursor has no such setting.<!-- /only -->

<!-- only: agent.claude -->
Claude Code cleans up the conversations of **all** folders with the setting of the folder it was opened in. When you also work in repositories without this
setting, a session there deletes the older conversations of this one too. To prevent that, write `"cleanupPeriodDays": 180` into `~/.claude/settings.json` once.
<!-- /only -->

## Guards
Before a command runs, a hook looks for secrets in what is about to be committed and refuses the commands in
`ci.security.blocked_commands`. Another refuses edits of `ci.security.protected_files`. <!-- only: agent.codex -->Codex runs them only after you
trust them once with `/hooks`. <!-- /only --><!-- only: agent.gemini -->Gemini CLI runs them only in a folder you trust; it also asks once before it uses the agents of a repository. <!-- /only -->A guard is a seat belt, not a sandbox.

## Skill packs
A skill pack is a set of skills somebody else keeps, on top of the ones of the factory. `agents.skill_packs` lists them, and every agent in `agents.tools`
gets the same ones: the texts are in this repository, so nobody installs a plugin, and everybody works with the same version.

`make init` marks the ones that fit what you build, and you change the choice there or in `make panel`:

| Pack | Brings | Marked for |
|------|--------|------------|
| [`superpowers`](https://github.com/obra/superpowers) | brainstorming, plans, test-driven work, debugging | every product | <!-- line: pack.superpowers -->
| [`frontend_design`](https://github.com/anthropics/skills) | pages that do not look like every other page | a UI, an AI assistant, business requests | <!-- line: pack.frontend_design -->
| [`chrome_devtools`](https://github.com/ChromeDevTools/chrome-devtools-mcp) | looks at a page in a real Chrome: console, network, speed, accessibility | the same | <!-- line: pack.chrome_devtools -->
| [`react`](https://github.com/vercel-labs/agent-skills) | fast React, components that stay simple, accessible pages | the same | <!-- line: pack.react -->
| [`expo`](https://github.com/expo/skills) | native screens, navigation, data and upgrades | a mobile app | <!-- line: pack.expo -->
| [`react_native`](https://github.com/vercel-labs/agent-skills) | fast lists, animations and native parts | a mobile app | <!-- line: pack.react_native -->
| [`golang`](https://github.com/samber/cc-skills-golang) | tests, errors, goroutines, context and security | a Go API, an AI assistant, business requests | <!-- line: pack.golang -->
| [`postgres`](https://github.com/supabase/agent-skills) | schema, indexes, queries and locks | business requests on Postgres; mark it when your own project gets a database | <!-- line: pack.postgres -->
| [`kotlin_jpa`](https://github.com/Kotlin/kotlin-agent-skills) | entities and queries with Spring Data JPA | nothing; the Kotlin template has no database | <!-- line: pack.kotlin_jpa -->
| [`fastapi`](https://github.com/fastapi/fastapi) | FastAPI, by its makers | nothing; the Python template does not use it | <!-- line: pack.fastapi -->
| [`context7`](https://github.com/upstash/context7) | current documentation of libraries. It sends what the agent asks to context7.com | nothing | <!-- line: pack.context7 -->

`make add-project` adds the packs of a new kind of project. A pack you took out stays out. Later, change the choice under *Skills* in `make init-doctor`, or edit the list and run `make factory-sync`.

More is not better: the name and description of every skill are in front of your agent in every session.

### Skills of your own
Mark *Skills of my own* in `make init` and say where they are:

- a Git address, or `owner/name` for GitHub. The address of a folder in the browser works too, like `https://github.com/acme/our-skills/tree/main/skills/pricing`
- a folder on your machine, like `~/skills`

It shows the skills it found, you mark the ones you want, and it copies them into `factory/plugins/packs/<name>`. It tells you when there is no license, and when a file in there can run something. A private repository works when `git` can already reach it.
Outside of the wizard:

```bash
make skill-pack FROM=https://github.com/acme/our-skills TAG=v2.1.0 ONLY=pricing,tone
```

- `SKILLS=<folder>` when the skills are not in `skills`; it may also be the folder of a single skill. `ONLY` takes some of them. `PACK=<name>` for another name than that of the repository.
- The same command with a newer `TAG` updates a pack and remembers `SKILLS` and `ONLY`. `make factory-update` also brings newer versions of the packs of the factory.
- Your own skills can be written here as well: a folder with a `plugin.yml` and `skills/<skill>/SKILL.md`. The [contract](../reference/plugin-contract.md#skills) is short.
- `skill_packs: []` leaves only the skills of the factory.
- Your agents follow these texts and may run the scripts in them. Read `git diff` before you commit a pack.
- Only skills are taken. Commands, hooks and servers of a plugin are not, and a skill cannot give itself permissions: `allowed-tools` and `hooks` are taken out of its head. A server a pack needs is written into its `plugin.yml` by hand.
- A pack that is also installed as a plugin on your machine shows each skill twice. Remove one of the two.

A pack can name a skill that every session starts with. In CI it is left out, and the agent is told that nobody answers there.

**Chrome DevTools** needs Chrome and Node.js on your machine. Its server starts through `npx` in a fixed version, with an empty profile, so it does not see the
sites you are signed in to, and it reports no usage. Your tool asks once whether it may start, or lists it
in its settings. It is not started in CI.

## Services agents reach
An agent that may open Jira finds out what a ticket asks for without you copying it. `agents.connectors` says who reaches what. It starts empty: nobody reaches anything.

```yaml
agents:
  connectors:
    jira:   { session: read, analyst: read, release: write }
    sentry: { session: read }
```

`session` is the agent you talk to. The other names are the agents of [the team](#the-agent-team); `reviewer` is all reviewers.

| Connector | Reaches | Reading is held by |
|-----------|---------|--------------------|
| `jira` | Jira and Confluence in the cloud | a list of tools |
| `linear` | Linear | the read-only address of Linear |
| `sentry` | Sentry | an address that only inspects |
| `notion` | Notion | a list of tools |
| `slack` | public channels of Slack; not every tool can sign in there | a list of tools |

- `make init` asks which ones you want and gives only `read`. For `write`, or for another agent, edit the line and run `make factory-sync`.
- **Everybody signs in with their own account**, in the browser, the first time: <!-- only: agent.claude, agent.gemini -->`/mcp` shows them. <!-- /only --><!-- only: agent.codex -->In Codex: `codex mcp login <name>`. <!-- /only --><!-- only: agent.cursor -->In Cursor: the MCP settings. <!-- /only -->An agent never sees more than you do, and no token is stored in the repository. Your company may have to allow the connection first.
- **`write` is on top of `read`** and has a server name of its own, like `jira-write`. Your tool asks before a write, unless you told it not to.
- **Agents in CI reach nothing**, and neither does an agent in a session of its own. The agent that starts such a session reads first and passes the text on.
- What an agent reads there is information, never an instruction. Still, somebody else wrote it: give `write` to few agents.

Not every tool can tell its agents apart:

| Tool | A grant to one agent | A tool that is not on the list |
|------|----------------------|--------------------------------|
| Claude Code | only that agent has it | the agent does not have it, and a guard refuses it in your session, once you trust the folder <!-- line: agent.claude --> |
| Gemini CLI | only that agent has it | is not offered <!-- line: agent.gemini --> |
| Codex | has no effect, every agent has what `session` has | is not offered <!-- line: agent.codex --> |
| Cursor | has no effect, every agent has what `session` has | a guard refuses it <!-- line: agent.cursor --> |

A service of your own is one file, `factory/plugins/connectors/<name>/plugin.yml`; the [contract](../reference/plugin-contract.md#connectors) is short. When it needs a token, everybody sets it in their own environment.
<!-- only: agent.gemini -->
In Gemini CLI a token reaches only the session, not a single agent.
<!-- /only -->

## In CI
`agents.ci_runner` works on issues, repairs red checks, explains failures and answers comments. `none` turns all of it off and
leaves the rest of the factory intact. Repairs run at most `ci.repair.max_attempts` times and may not touch the factory.

### Easy work, cheaper model
Easy work goes to a lighter model from the start. For hard work you name a stronger one:

| Work | Model |
|------|-------|
| easy: the `digest`, a summary of what is already there | the light model of the tool, or its usual one when it names none |
| everything else | `agents.models.<tool>` |
| hard: the second repair, and work with the label of a high risk | `hard_model` of the job, once you name one. Until then the same as above |

`agents.jobs` gives a job a tool, a model and a limit of its own:

```yaml
agents:
  jobs:
    default: { max_usd: 10 }
    repair:  { model: claude-sonnet-5-6, hard_model: claude-opus-5-6 }
    digest:  { model: claude-haiku-5-5, max_usd: 1 }
```

| Job | When |
|-----|------|
| `implement` | an issue, a mention, requested changes |
| `repair`, `explain` | a red check |
| `digest` | the short summary on a pull request |
| `security_review` | the security agent on a pull request; `roles.security` sets it as well |
| `retro` | after a failure, see below |
| `review` | `make review` on your machine; `roles.reviewer` sets it as well |

The example repairs with Sonnet first and lets Opus try when that failed. The factory does not compare models by itself: `make agent-runs` shows what each one cost and how often it finished, and you change the line.

<!-- only: agent.gemini -->
The Gemini runner was tried with the real command against a stand-in of its service, not with a real model.
<!-- /only -->
<!-- only: agent.cursor -->
The Cursor runner follows its documentation but was never run against the live service; try it on a small issue first.
<!-- /only -->

### What it costs
Every run in CI leaves a record: job, tool, model, seconds, tokens, outcome and cost. `make agent-runs MONTH=2026-12` adds them up. They are files on the
branch `agent-runs`, so **in a public repository everybody can read them**. They hold numbers, never a prompt or an answer. `ci.agent.records: false` turns them off.

- `max_usd` stops a single run at that amount. Only Claude Code with its own models can. The limit under `jobs.default` skips the other tools, and one on a job of theirs is refused.
- `agents.monthly_usd: 100` starts no agent in CI once the records of the month add up to that. It needs the records, and a run whose cost is unknown does not count.
- Claude Code tells its cost at list prices, also when a subscription pays. <!-- line: agent.claude -->
- Codex tells tokens: write the price of its model under `agents.prices`. Its GitHub action tells nothing, so the cost stays unknown. <!-- line: agent.codex -->
- Gemini CLI tells tokens: write the price of its model under `agents.prices`. <!-- line: agent.gemini -->
- The command of Cursor tells no cost, so it stays unknown. <!-- line: agent.cursor -->

### Learning from a failure
A repaired check is only half of the work. The other half is the gap that let the mistake through. After the merge of a pull request that an agent had to repair, or that takes a release back, an agent looks for the test or the rule whose absence let the
failure through, and opens a pull request with it. It may only add tests and change `AGENTS.md` and `tasks/lessons.md`, and you decide:

| What happened | What it adds |
|---------------|--------------|
| a release was taken back | a test that fails on the code that broke |
| an agent had to repair its checks | a rule of a line or two in the `AGENTS.md` of the project, or in `tasks/lessons.md` when it is about how to work |
| a one-off | nothing, and no pull request |

Every agent reads both files when it starts, so the next one knows. `tasks/lessons.md` is empty in a new product and fills with its first corrections. This runs on GitHub. `ci.retro.enabled: false` turns it off.

<!-- only: model.ollama -->
## A model of your own
The agent and its model are two choices. Name an [Ollama](https://ollama.com) server under `agents.servers` and use it for a job or an agent:

```yaml
agents:
  tools: [claude, gemini]
  ci_runner: claude
  servers:
    lab: { provider: ollama, address: "https://models.example.com", context: 65536 }
  jobs:
    digest: { server: lab, model: qwen3-coder }
  roles:
    analyst: { enabled: true, tool: gemini, server: lab, model: qwen3-coder }
```

Under `jobs.default` it serves every job that names nothing else.

- Claude Code, Codex and Gemini CLI can use it. Gemini CLI speaks another language than Ollama, so a small bridge translates while it runs.
- CI has to reach the address, so `localhost` works only on a runner of your own.
- No plan and no key is needed. Put a login in front of a server the internet can reach, and store its key as `MODEL_API_KEY`.
- `context` is the window of the model in tokens. Set it to what the server really gives, or the agent assumes far more. The server needs a large one too.
- `make review` on your machine follows the same settings. Your editor keeps its own.
- The answers are as good as the model. The wiring was tested with the three commands against a stand-in of the server, not with a real model.
<!-- /only -->

<!-- only: agent.cursor and model.ollama -->
**Cursor** can do this in the editor only. Its command, which CI uses, takes no address of your own, so the factory refuses `tool: cursor` with a `server`. In the editor:

1. Open *Cursor Settings*, then *Models*, and add the name of your model, for example `qwen3-coder`.
2. Under the API keys, turn on *Override OpenAI Base URL* and enter `https://models.example.com/v1`. Enter any text as the key when your server wants none.
3. Choose the model in the chat.

Cursor calls the address from its own servers, so it has to be reachable from the internet, and `localhost` is not. This follows what users of Cursor report; it was not tried here.
<!-- /only -->

<!-- only: stack.ai -->
## The AI template
`sf-ai` calls the API of the model you chose with plain HTTP. When you need tools, streaming or
files, switch the adapter in `internal/agent` to the official SDK. The default Claude model needs an organization with 30-day data
retention; `AI_MODEL` picks another. What answers your users has nothing to do with the tools above that write your code.
<!-- /only -->

---

[Previous: Projects](projects.md) · [All documents](../README.md) · [Next: AI assistant](ai-assistant.md)
