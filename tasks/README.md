# Working memory

`tasks/<id>/state.md` lets any session, on a machine or in CI, continue a task that another one started. Copy
`tasks/_template/state.md` when a task will span several sessions or runs in a loop. Skip it for a quick change.
`<id>` is the issue number with a short name (`142-search`), or just a short name.

1. **Read it first.** It holds the goal, the decisions, what is done and what comes next.
2. Work on the next item.
3. **Update it last.** Keep it short: a checklist, not prose.

It lives on the branch of the task and is deleted before the pull request merges. `tasks/lessons.md` stays: it holds
the rules that corrections taught us. Whoever is corrected adds one. After a failure in CI an agent proposes one as well, in a pull
request of its own; see [Learning from a failure](../doc/guide/coding-agents.md#learning-from-a-failure).
