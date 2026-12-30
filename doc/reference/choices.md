[Documentation](../README.md) / Reference

# Defaults and alternatives

What `make init` takes when you only press Enter, and what else there is. Every choice stands in `factory.yml`, where you can change it later: edit the
line and run `make factory-sync`.

## The factory

| What | Default | Also there | In `factory.yml` |
|------|---------|------------|------------------|
| Git host | GitHub | GitLab, on gitlab.com or your own server | `repository.host` |
| Coding agents | the ones found on your machine | Claude Code, Codex, Cursor, Gemini CLI, several at once, or none | `agents.tools` |
| Agent in CI | the first of them | any other of them, or none | `agents.ci_runner` |
| Model of an agent | the default of its tool | any model it knows, another for each job and each agent, or your own Ollama server | `agents.models`, `jobs`, `roles`, `servers` |
| Skill packs | those that fit your projects | every other pack, your own from Git or a folder, or none | `agents.skill_packs` |
| Services agents reach | none | Jira and Confluence, Linear, Sentry, Notion, Slack, or your own server; to read or also to write, for each agent | `agents.connectors` |
| Runs on | nothing yet | Kubernetes, Railway, Coolify, several at once | `targets` |
| Image registry | the one of the Git host | GitHub, GitLab, DigitalOcean, or any other | `registry.provider` |

## The projects

| Project | Default | Also there | In `factory.yml` |
|---------|---------|------------|------------------|
| API | Kotlin | Go, Node.js, Python | `stack` |
| UI | React | your own with *Something else* | `stack` |
| Mobile | Expo | your own with *Something else* | `stack` |
| AI assistant: model | Claude | OpenAI, Gemini, Ollama | `model` |
| AI assistant: database | Postgres | MySQL or MariaDB, SQLite; without an address it keeps nothing | `database` |
| Business requests: model | Claude | OpenAI, Gemini, Ollama. They talk, and your agent in CI writes the code | `model` |
| Business requests: database | Postgres | MySQL or MariaDB, SQLite | `database` |

An API starts without a database, because most of them need one of their own kind. Business requests need GitHub.

## Bring your own
Each name in these tables is a folder with a [contract](plugin-contract.md), except the stacks, which are a [template](../guide/projects.md#bring-your-own-stack).

---

[Previous: factory.yml](factory-yml.md) · [All documents](../README.md) · [Next: Make contract](make-contract.md)
