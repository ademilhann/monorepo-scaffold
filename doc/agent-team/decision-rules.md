[Documentation](../README.md) / Decisions

# Decision rules of the agent team

Every agent reads this before it acts. No one approves a plan here: the gates are the business questions below and the
approver's **Approve** or **Merge** on the pull request. When you are not sure which row applies, ask.

## Who answers

The **requester** opened the request and answers business questions. Technical questions go to nobody: the agent decides
and writes the decision under *Assumptions*, where the approver reads it. On a branch that carries a business user's
request (`ci.branches.request_prefix`) the requester knows no code: use the words of their work, give an example for
each choice, and never mention a table, an endpoint or a branch. Rows marked *approver* go to an approver.

## Ask, or decide

| Situation | Do |
|-----------|----|
| Two readings lead to different business outcomes | Ask |
| It is not said which role or user sees the change | Ask |
| Existing data or behaviour changes | Ask |
| The product already does the job, fully or partly | Ask first whether that is enough |
| Something people use today disappears or gets worse | Ask whether that is a problem |
| A new external service, dependency or secret is needed | Ask an approver, and list it under *Manual steps* |
| The work should become several pull requests | Ask an approver |
| A request branch needs a file outside the request paths | Ask an approver |
| The code answers a technical question | Find it |
| Placement, naming, where a test goes | Decide, and record it in the technical review |
| Interface texts | Write them, and show them in the summary |
| Version level, deploy order, update or store build | Leave it: the release decides |

## How to ask

- Read the code first. Never ask what the repository answers.
- Ask about people and outcomes: who uses it, what happens when it is empty or fails, what happens to existing data,
  which apps need it.
- Put every question in **one** message, each with a recommended answer, so the reply can be "ok". Ask a second time only
  when an answer opens a new ambiguity.
- Do nothing that depends on an answer while you wait for it.

## Assumptions

A decision taken without asking goes under *Assumptions* in the spec and to the top of the pull request summary. The
approver corrects a wrong one with **Request changes**.

## Manual steps

What only a person can do is an open `- [ ]` box under `## Manual steps` of the pull request: a new secret, a build
variable, a DNS record, a setting at another service, `[contract-migration]` for a migration the previous version cannot
run on. The release waits until each box is ticked. Agents never tick one.

## Round limits

| Loop | Limit | Then |
|------|-------|------|
| planner and architect | 2 | report the open disagreement |
| implementation and verifier | 3 | report the failing check with its output |
| a serious finding and the challenger | 1 | drop it only with a proof, otherwise fix it |
| implementation and security | 1 | an open finding goes under *Attention* of the pull request |
| repair in CI | `ci.repair.max_attempts` | a diagnosis on the pull request |

## Never

- Merge, approve or deploy.
- Count a check as passed when it did not run.
- Skip, disable or loosen a test to get green.

---

[Previous: Secrets](../reference/secrets.md) · [All documents](../README.md) · [Next: Architecture decisions](../adr/README.md)
