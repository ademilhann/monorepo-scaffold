---
name: agent-team
description: Carries a feature or fix request from analysis to a pull request that is ready to approve, with one agent per step. Use when the user hands over a request to be done end to end, or says "agent team". Never merges or deploys.
---

# Agent team

The session that runs this skill calls every agent in turn, talks to the requester and writes the code.
Read `doc/agent-team/decision-rules.md` before step 1. Without subagents, do each step yourself with the
role file of your tool (in `agents`, inside its folder) as the instructions.

`agents.roles` in `factory.yml` says who is on the team. An agent that is turned off has no file: skip its step, do not
play its part, and name it in the report. An agent with a tool or a server of its own works in another session. Its file
says so and calls `bash scripts/agent/role.sh <agent>`, which takes the task on standard input. Never do the work of
such an agent yourself when the command fails, because it exists to look with other eyes. Report the failure.

Start `tasks/<slug>/state.md` from `tasks/_template/state.md`. Read it first and update it last at every
step, with every decision you take without asking and every departure from the plan. It survives a full context window or a new session.

## Steps
1. **Branch.** Create one with an agent prefix of `factory.yml` (for example `agent/<slug>`) from the
   default branch, unless the session already has one.
2. **Analyse.** Call `analyst` with the request, word for word. Send its questions to the requester in
   **one** message, with the recommended answers, and wait. Call it again only when an answer opens a new
   ambiguity.
3. **Plan.** Call `planner` with the analysis and the answers. A proposed split goes to the requester.
4. **Review the plan.** Call `architect`. `needs-decision` goes to the requester. Findings go back to the
   planner at most 2 times, then the disagreement is a blocker you report.
5. **Implement.** Task by task, inner ring first: write the failing test, see it fail, write the least
   code, see it pass. One commit per concern.
6. **Verify.** Call `verifier`. It runs the checks and looks at the running program. Fix what is red and call it again, at
   most 3 times. A finding of its review goes through step 8 first.
7. **Look for holes.** Call `security` with the range of the branch.
8. **Challenge.** When there is a Blocker or a Major, call `challenger` once with the range and those findings, word for
   word, without your own opinion. Drop a finding only when it is `refuted` and you can see the proof. Fix the others with a
   test, then verify again. What stays open goes under *Attention* of the pull request, and a refuted Blocker is named there
   too, with its proof.
9. **Push.** `git push -u origin <branch>`. Never force.
10. **Open the pull request.** Call `release` for the title and the body.
<!-- only: host.github -->
   Then run the workflow that opens it as the release bot, because a pull request you open yourself
   belongs to your user, who then cannot approve it:
   `gh workflow run open-agent-pr.yml -f branch=<branch> -f title="<title>" -f body="<body>"`.
<!-- /only -->
<!-- only: host.gitlab -->
   Then run `glab mr create --source-branch <branch> --title "<title>" --description "<body>"`. Without `glab`,
   give the requester the address that `git push` printed, with the title and the body.
<!-- /only -->
11. **Report** in one short message: the link, the assumptions, the manual steps, and the agents that did not look.

## After the pull request
- A red check: fix it on the same branch. <!-- only: host.github -->CI also repairs it, up to `ci.repair.max_attempts` times.<!-- /only -->
- Requested changes: answer every comment on the same branch.
- Approved or merged: the pipeline does the rest and writes the result on the pull request.

## Never
- Merge, approve or deploy, or run `make deploy` or `make undo`.
- Tick a box under `## Manual steps`.
- Say a check passed when it did not run.
