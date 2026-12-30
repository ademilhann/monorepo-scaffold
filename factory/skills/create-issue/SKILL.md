---
name: create-issue
description: Creates an issue for a task.<!-- only: host.github --> The coding agent in CI picks it up and turns it into a pull request.<!-- /only --> Use when the user wants to hand over a task as an issue.
---

# Issue

1. You need the project (one of `projects` in `factory.yml`), the task and how to know it is done. Ask once
   for whatever is missing. Propose separate issues when the task holds more than one concern.
2. Write the title as a clean imperative summary of at most 72 characters.
3. Create it like this<!-- only: host.gitlab -->, with `glab issue create --title "<title>" --description "<body>"` and no label<!-- /only -->:

```bash
gh issue create --label agent-ready --title "<title>" --body "**Project:** <project>

## Task
<what to do>

## Definition of done
- <one checkable sentence per line>
- Covered by a test"
```

<!-- only: host.github -->
The label starts `agent.yml`, which only listens to the approvers in `factory.yml`. With `agents.ci_runner: none` nobody
picks it up: leave the label out and say so.
<!-- /only -->

<!-- only: host.gitlab -->
No agent takes issues on GitLab, so the issue is a note for people; say that too.
<!-- /only -->

Report the link.
Create one issue and nothing else. When it fails, show the error and stop.
