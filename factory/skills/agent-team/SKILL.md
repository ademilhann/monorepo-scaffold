---
name: agent-team
description: Carries a feature or fix request from analysis to a pull request that is ready to approve, with one agent per step. Use when the user hands over a request to be done end to end, or says "agent team". Never merges or deploys.
---

# Agent team

The session that runs this skill calls every agent in turn, talks to the requester and writes the code.
Read `doc/agent-team/decision-rules.md` before step 1. Without subagents, do each step yourself with the
role file of your tool (`.claude/agents`, `.codex/agents` or `.cursor/agents`) as the instructions.

Start `tasks/<slug>/state.md` from `tasks/_template/state.md`. Read it first and update it last at every
step: it survives a full context window or a new session.

## Steps
1. **Branch.** Create one with an agent prefix of `factory.yml` (for example `claude/<slug>`) from the
   default branch, unless the session already has one.
2. **Analyse.** Call `analyst` with the request, word for word. Send its questions to the requester in
   **one** message, with the recommended answers, and wait. Call it again only when an answer opens a new
   ambiguity.
3. **Plan.** Call `planner` with the analysis and the answers. A proposed split goes to the requester.
4. **Review the plan.** Call `architect`. `needs-decision` goes to the requester. Findings go back to the
   planner at most 2 times, then the disagreement is a blocker you report.
5. **Implement.** Task by task, inner ring first: write the failing test, see it fail, write the least
   code, see it pass. One commit per concern.
6. **Verify.** Call `verifier`. Fix what is red and call it again, at most 3 times.
7. **Push.** `git push -u origin <branch>`. Never force.
8. **Open the pull request.** Call `release` for the title and the body, then run the workflow that opens
   it as the release bot:
   `gh workflow run open-agent-pr.yml -f branch=<branch> -f title="<title>" -f body="<body>"`.
   A pull request you open yourself belongs to your user, who then cannot approve it.
9. **Report** in one short message: the link, the assumptions, the manual steps.

## After the pull request
- A red check: fix it on the same branch. CI also tries twice on its own.
- Requested changes: answer every comment on the same branch.
- Approved or merged: `release-on-approve.yml` does the rest and writes the result on the pull request.

## Never
- Merge, approve or deploy, or run `make deploy` or `make undo`.
- Tick a box under `## Manual steps`.
- Say a check passed when it did not run.
