# Changelog

All notable changes, in the format of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added
- The factory: one `factory.yml` for every rule, generated workflows, agent files and make targets.
- Templates for Kotlin, Go, Node.js and Python APIs, a React UI with any number of apps, an Expo app, an AI assistant and your own stack.
- The request portal: a colleague describes a change in a chat, agents build it, and the server opens the pull request.
- Deploy to Kubernetes, Railway and Coolify, with a watch and an automatic rollback.
- Agents, skills and guards for Claude Code, Codex and Cursor.
- The wizard: `make init` asks and explains, `make init-doctor` shows what is missing and sets it up with you, `make add-project` adds projects.
- `make init-apply` sets GitHub up at once: repository, labels, environment, tokens from files, the first push and the branch rules.
- `make factory-update` takes over a newer scaffold on a branch and keeps your own changes.
- `make` finds the JDK a Kotlin project asks for among the installed ones, and `make init-doctor` downloads it when it is missing.
- `make dev-<unit>` says which address it starts on, and a new project gets its own port in `local.env`.
- A website in `site/`, published on GitHub Pages, with the documentation as pages to read and search.
- The documentation tells one request from start to end, has a page for each role, and links every page to its neighbours
  (`make doc-links`).
- A guide with an example for the AI assistant: a support helper of a shop.
