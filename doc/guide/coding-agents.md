[Documentation](../README.md) / Guides

# Coding agents

`agents.tools` in `factory.yml` names the ones you use. The content is written once and generated for each tool, so the
rules do not depend on who holds the keyboard:

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  Source["factory.yml<br/>roles and skills"]:::person --> Sync["make factory-sync"]:::machine
  Sync --> Claude["Claude Code"]:::agent
  Sync --> Codex["Codex"]:::agent
  Sync --> Cursor["Cursor"]:::agent
```


| | Claude Code | Codex | Cursor |
|---|---|---|---|
| Rules | `CLAUDE.md` → `AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Agents | `.claude/agents` | `.codex/agents` | `.cursor/agents` |
| Skills | `.claude/skills` | `.agents/skills` | `.agents/skills` |
| Guards | `.claude/settings.json` | `.codex/hooks.json` | `.cursor/hooks.json` |

Change `factory/roles/` or `factory/skills/`, run `make factory-sync`, commit both. To add a tool, add its name to
`agents.tools` and sync. The wizard preselects the tool it runs in, or else the ones it finds on your machine.

## The agent team
`analyst` → `planner` → `architect` → you write the code → `verifier` → `release`, with one reviewer per project. The
`agent-team` skill runs them; [decision rules](../agent-team/decision-rules.md) say when they ask.

## Guards
Before a command runs, a hook looks for secrets in what is about to be committed and refuses the commands in
`ci.security.blocked_commands`. Another refuses edits of `ci.security.protected_files`. Codex runs project hooks only after you
trust them once with `/hooks`. A guard is a seat belt, not a sandbox.

## Superpowers
[Superpowers](https://github.com/obra/superpowers) is a plugin with skills for brainstorming, plans, test-driven work and debugging. With
`agents.superpowers: true` Claude Code is told to enable it for this repository. Codex and Cursor need one step on each machine:

- Codex: `/plugins`, search for superpowers, install.
- Cursor: `/add-plugin superpowers`.

## In CI
`agents.ci_runner` works on issues, repairs red checks, explains failures and reviews. `none` turns all of it off and
leaves the rest of the factory intact. Repairs run at most `ci.repair.max_attempts` times and may not touch the factory.
The Cursor runner follows its documentation but was never run against the live service; try it on a small issue first.

## The AI template
`ms-ai` calls the Claude API with plain HTTP to stay free of dependencies. When you need tools, streaming or files, switch
the adapter in `internal/agent` to the official SDK. The default model needs an organization with 30-day data retention;
`AI_MODEL` picks another.

---

[Previous: Projects](projects.md) · [All documents](../README.md) · [Next: AI assistant](ai-assistant.md)
