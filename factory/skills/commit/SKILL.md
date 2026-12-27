---
name: commit
description: Commits the current work with a Conventional Commits message. Use when the user asks to commit. Never pushes.
---

# Commit

1. Look at `git status`, `git diff --cached` and `git log -5 --oneline`. When files are staged, commit only
   those. Otherwise stage the files that belong to one concern, by name.
2. Stop when the change holds more than one concern, a secret or a generated file that
   `make factory-check` refuses, and say what you found.
3. Write the message: `<type>(<scope>): <description>`. The types and extra scopes are under `ci.commits` in
   `factory.yml`; every project and every released unit is a scope. English, lower case, imperative, at most
   72 characters. A breaking change gets a `BREAKING CHANGE: <what breaks>` footer, never a `!`.
4. Show the message, then commit. The hooks run; never pass `--no-verify`.

Skip flags go in the message only when the user asks: `[skip ci]` starts no workflow, `[skip-tests]` runs no
test (an approver then has to acknowledge it before the release) and `[skip-e2e]` leaves out the browser flows.
