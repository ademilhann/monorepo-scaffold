# Your first change

## With the agent on your machine

Open the repository in your coding agent and say what you want:

> Use the agent-team skill: greet people in Turkish when the browser asks for Turkish.

It asks its business questions in one message, writes a spec and a plan under `doc/superpowers/`, writes the tests and the
code, runs the checks and opens a pull request.

## With the agent in CI

Create an issue, choose the project, and give it the `agent-ready` label. `agent.yml` picks it up when an approver set the
label. On a pull request, mention the agent in a comment or request changes, and it continues on the same branch.

## Review it

Read the top of the pull request: what it does, what it **assumed**, what the risk is, which tests it deleted or loosened, and the
`## Manual steps`. Do those steps and tick them. Wrong assumption? **Request changes**.

## Release it

**Approve**. The release merges, bumps the version, builds, scans, deploys, watches and comments the result. If the pull
request is your own, GitHub does not let you approve it: press **Merge** instead, the same gate and release run.
