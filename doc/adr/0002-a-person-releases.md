# 0002: a person releases, a machine does the rest

**Context.** Agents can write, test and review. Letting them also decide what goes out removes the last independent look.

**Decision.** Only an Approve or Merge by a login in `repository.approvers` starts a release, and the release checks that itself, from the default
branch. Every doubt refuses. After the merge no person is needed: deploy, watch and rollback run alone.

**Consequences.** Agent pull requests need an author other than the approver, hence the release bot. A second gate is one setting away, through the
required reviewers of the environment.
