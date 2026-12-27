---
name: pre-push-review
description: How the optional review by the coding agent before a push works. Use when pushing with REVIEW=1, running make review or changing scripts/agent/review.sh.
---

# Review before a push

A plain push reviews nothing. `REVIEW=1 git push` runs `scripts/agent/review.sh` from the pre-push hook and
stops the push when the reviewer finds a blocker. `make review` runs the same without a push;
`RANGE=<from>...<to>` picks another range.

The diff is reviewed by the tool under `agents.ci_runner`, with the reviewer role of every project it touches.
`ci.review` in `factory.yml` holds the time limit and the largest diff. A review that could not run says so and
does not count as passed.
