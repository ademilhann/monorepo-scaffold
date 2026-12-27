# 0001: one file holds every rule

**Context.** Rules of a pipeline spread over workflows, scripts, hooks and agent instructions, and then disagree.

**Decision.** `factory.yml` holds every rule. Scripts read it when they run. What cannot read it (workflows, agent files, make targets) is
generated from it, committed, and compared in CI.

**Consequences.** A rule changes in one line. A generated file cannot be edited by hand. The generator uses nothing but Node.js and one vendored
YAML parser, so it runs before anything is installed.
