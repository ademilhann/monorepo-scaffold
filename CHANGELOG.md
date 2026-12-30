# Changelog

All notable changes, in the format of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added
- The factory: one `factory.yml` for every rule, generated workflows, agent files and make targets.
- Templates for Kotlin, Go, Node.js and Python APIs, a React UI with any number of apps, an Expo app, an AI assistant and your own stack.
- The request portal: a colleague describes a change in a chat, agents build it, and the server opens the pull request.
- Deploy to Kubernetes, Railway and Coolify, with a watch and an automatic rollback.
- Agents, skills and guards for Claude Code, Codex, Cursor and Gemini CLI.
- The wizard: `make init` asks and explains, `make init-doctor` shows what is missing and sets it up with you, `make add-project` adds projects.
- `make panel` sets the product up and changes every setting in the browser, only on your machine, and `make settings` does the settings in the terminal. Both show the changed lines before they write and keep your comments.
- `make plan` shows how the generated files, GitHub, Railway and Coolify differ from `factory.yml`, and `make apply` makes them match after one question. Nothing is deleted there and no state is stored.
- `make factory-update` takes over a newer scaffold on a branch and keeps your own changes.
- A deploy target is a plugin: one folder under `factory/plugins/targets` with a contract that is checked before anything runs.
- Image registries and coding agents are plugins too, and Claude Code, Codex and Gemini CLI can work with a model of your own Ollama server.
- Skill packs are plugins, and every agent gets the same ones. The wizard marks those that fit your projects: Superpowers for all, Frontend design, Chrome DevTools and React for a UI, Expo and React Native for a mobile app, Go for a Go API. Postgres, JPA, FastAPI and Context7 are there to choose.
- Skills of your own from a Git address or a folder, in `make init` or with `make skill-pack`. A skill cannot give itself permissions.
- Several AIs side by side: a tool, a model and a server for each job (`agents.jobs`) and each agent (`agents.roles`), a cheaper model for easy work and a stronger one for the second try.
- An agent can work in a session of its own with another tool, so that Codex looks for holes in what Claude Code wrote. `enabled: false` turns an agent off.
- A security agent, in the team, in `make review` and as a step of every pull request.
- A record of every agent run in CI, `make agent-runs`, a limit for one run and one for the month.
- After a repair or a rollback an agent proposes the missing test or rule.
- The templates show a full package structure, each `AGENTS.md` says where a new file goes, and the architecture tests check it. Their names start with `sf` instead of `ms`.
- The steps of a pull request are plugins: `ci.steps` lists them, one folder adds one, and a step answers in JSON and never sees a token.
- The Git host is a plugin: the release gate, the rollback and the results of a pull request are scripts with tests that call `host <action>`, and GitHub is the first host.
- GitLab is the second Git host, on gitlab.com and on your own server, with the free edition: checks, approval, release, watch, rollback, `make init`, `make plan` and `make apply`.
- `make` finds the JDK a Kotlin project asks for among the installed ones, and `make init-doctor` downloads it when it is missing.
- `make dev-<unit>` says which address it starts on, and a new project gets its own port in `local.env`.
- A website in `site/`, published on GitHub Pages, with the documentation as pages to read and search.
- The documentation tells one request from start to end, has a page for each role, and links every page to its neighbours
  (`make doc-links`).
- The AI assistant and the request portal work with Claude, OpenAI, Gemini or your own Ollama server, and keep their data in Postgres, MySQL or SQLite. The wizard asks, Claude and Postgres are the defaults, and each one is a plugin. With another model than Claude, the coding agent in GitHub Actions writes the code of a request.
- `make try-<unit>` starts a unit, asks its addresses, opens a page in Chrome, reads its console and stops it again. The verifier uses it, so an agent sees its work run and not only its tests pass.
- A challenger agent tries to prove every serious finding wrong before anybody repairs it, also in `make review`.
- A pull request starts *Attention* with what is hardest to undo and lists under *Decisions* what the agents decided alone.
- Agents reach services: `agents.connectors` says for each agent whether it may read or write in Jira, Linear, Sentry, Notion or Slack. Each one is a plugin, `make init` gives only `read`, everybody signs in with their own account, and agents in CI reach none.
- The skill `clean-up` looks through whole projects for code nobody needs and for useless or flaky tests, lets the challenger doubt each finding, and removes only what a person approves.
- Claude Code and Gemini CLI keep conversations for 180 days instead of 30 (`agents.history_days`).
- A product holds only what you chose: no code, document or step about a tool you do not use. The rest waits packed in `factory/shelf.json.gz` and arrives when you choose it.
- `make init` can suggest everything and asks three questions then. What needs nothing from you is done alone: the dependencies, and on GitHub the Actions, labels and environment.
- The panel explains every setting of `factory.yml` with its possible and usual values, also next to the text, and runs every command of the terminal.
- `make send` commits and pushes everything you changed, or opens a pull request, and `make latest` brings the newest main branch.
- Windows without WSL: `.\make panel` and every other command run from PowerShell, with Git for Windows. CI tests it on a Windows machine.
- `make init` and `make panel` look for git, jq and Node.js before the first question and offer to install what is missing.
- A tutorial for people who are not developers.
- A guide with an example for the AI assistant: a support helper of a shop.
