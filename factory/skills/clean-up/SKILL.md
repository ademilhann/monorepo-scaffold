---
name: clean-up
description: Looks through the whole repository for code nobody needs and tests that prove nothing or fail by chance, and removes only what a person approves. Use for "clean up", "dead code", "useless tests" or "flaky tests", never on the way in another task.
---

# Clean up

A review sees one change. This looks at everything that is already there. It ends in a list, and a person decides what goes.

## 1. Agree on the ground
Take the projects the user names, or go through all `projects` of `factory.yml` one at a time. Leave out generated files,
`factory/plugins/packs`, and what an open pull request changes. Start `tasks/clean-up/state.md` when it is more than one project.

## 2. Look
Run `make <project>-test` first. A project that is red gets repaired before it gets cleaned.

| Code nobody needs | How to know |
|-------------------|-------------|
| nothing calls it | search its name in **all** projects, and in configuration, routes, templates, SQL and annotations |
| one caller, and it only passes the call on | read both; a port that keeps a boundary stays |
| an option, a flag or a parameter with one value everywhere | list the callers |
| a check for something the types or the caller already rule out | name the line that rules it out |
| the same rule written twice | both places, and which one stays |
| a dependency nobody imports | the import, the build files and the plugins that load it by name |

| Tests that do not help | How to know |
|------------------------|-------------|
| passes whatever the code does | break the rule it is named after: the test stays green |
| repeats another test | break the rule: both turn red, for the same reason |
| only proves that a mock returns what it was told | nothing of the project runs between the mock and the check |
| fails by chance | run `make <project>-test` five times without a change; write down which test failed and how often |

Use the compiler, the linter and the coverage the project already has. A new tool is a new dependency: ask first.
Break code only in a copy (`git worktree add "$(mktemp -d)/copy" HEAD`) and remove the copy afterwards with `git worktree remove`.

A test that fails by chance is repaired, not removed: it often shows a real race, an open clock or an order that is not
guaranteed. A rule that would lose its only test is never on the list.

## 3. Doubt
Give the findings, word for word and without your opinion, to the agent `challenger`, one project at a time. What it refutes
is dropped. What stays open is shown as open, not as a finding. When the agent is turned off, say that nobody doubted the list.

## 4. Ask
Show one table for each project, the safest first, and stop:

`<number> | <file:line> | <what goes> | <proof that nobody needs it> | <what could break> | <lines>`

Nothing is deleted before the user names the numbers. No answer is no. An endpoint, a database column, an event, a setting
of an environment or anything a released mobile app calls may have users outside the repository: mark these, and never
propose them together with the others.

## 5. Remove
On a branch with an agent prefix, one pull request for each project, one commit for each number, so that every one can be
taken back alone. Run `make <project>-before-commit` after each. When it turns red, take that commit back and report it; do not
repair around it. Name every removed test in the pull request with the reason, because a removed test looks like a trick.

## Report
How many findings, how many were refuted, what was removed, what is left and why, and what nobody could check.
