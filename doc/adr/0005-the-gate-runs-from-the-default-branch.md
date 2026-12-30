[Documentation](../README.md) / Decisions

# 0005: on every host the gate runs from the default branch

**Context.** Some Git hosts enforce approvals only in a paid edition, and some have no event for one. The scaffold is public, so it has to work on the
free edition and on servers of its users.

**Decision.** The factory never relies on a rule of the host. The scripts under `scripts/ci` read the approval, the commit it belongs to and the checks, and
they ask a [host plugin](../reference/plugin-contract.md#hostsh) for the facts. An
approval starts a pipeline of the default branch<!-- only: host.gitlab -->; on GitLab a webhook of the project calls the pipeline trigger of the same project<!-- /only -->. Jobs of a merge request hold no token that may write.

**Consequences.** One set of rules serves every host and is tested without one. Free and paid editions behave the same. <!-- only: host.gitlab -->Every event of a merge request starts a pipeline
on GitLab; the ones that need no answer run no job. <!-- /only -->What a host cannot do is named in `make plan` and not hidden.

---

[Previous: 0004: a technology is a plugin with a contract](0004-a-technology-is-a-plugin.md) · [All documents](../README.md)
