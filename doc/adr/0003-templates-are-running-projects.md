[Documentation](../README.md) / Decisions

# 0003: templates are running projects

**Context.** Templates full of placeholders cannot be compiled, so they rot.

**Decision.** Everything under `templates/` builds, tests and starts as it is, under the name `sf`. The wizard copies a template and replaces that name.
Each holds one slice that says Hello World through every ring, and as few dependencies as possible.

**Consequences.** CI of the scaffold runs the templates themselves. A template must not use `sf-` or `SF` for anything but its name. The scaffold
decides on no database, no authentication and no component library.

---

[Previous: 0002: a person releases, a machine does the rest](0002-a-person-releases.md) · [All documents](../README.md) · [Next: 0004: a technology is a plugin with a contract](0004-a-technology-is-a-plugin.md)
