---
name: issue
description: Creates a GitHub issue that the coding agent in CI picks up and turns into a pull request. Use when the user wants to hand over a task as an issue.
---

# Issue

1. You need the project (one of `projects` in `factory.yml`), the task and how to know it is done. Ask once
   for whatever is missing. Propose separate issues when the task holds more than one concern.
2. Write the title as a clean imperative summary of at most 72 characters.
3. Create it:

```bash
gh issue create --label agent-ready --title "<title>" --body "**Project:** <project>

## Task
<what to do>

## Definition of done
- <one checkable sentence per line>
- Covered by a test"
```

The label starts `agent.yml`, which only listens to the approvers in `factory.yml`. Report the link.
Create one issue and nothing else. When it fails, show the error and stop.
