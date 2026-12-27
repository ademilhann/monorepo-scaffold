---
name: new-slice
description: Step by step recipe for a new endpoint, use case or slice in an API project (Kotlin, Go, Node.js or Python), copied from the greeting slice. Use when adding, planning or reviewing one.
---

# New slice

The greeting slice is the reference in every API project. Copy its shape, not its words.

| Part | Holds | Kotlin | Go, Node.js, Python |
|------|-------|--------|---------------------|
| `domain` | rules, value objects, the ports it needs from others | `modules/<slice>/domain`, ports in `domain/spi` | `modules/<slice>/domain` |
| `infrastructure` | adapters that fulfil the ports: databases, other slices, other services | `infrastructure/client`, `infrastructure/persistence` | `infrastructure` |
| `rest` | reads the request, calls one use case, writes the answer | `rest/controller` | `rest` |

1. **Journey test first**: call the endpoint through HTTP, see 404.
2. **Domain test, then domain.** A rule lives on the value object or the aggregate that owns the data. A
   broken rule is a `Fault` with a code such as `greeting.name-too-long`, never a message for people.
3. **Infrastructure.** One adapter per port. A slice reaches another slice only here.
4. **Rest.** One line per endpoint. A branch or a second collaborator belongs one ring in.
5. **Wire it** in `di` or `app` (Spring does it on its own in Kotlin).
6. A new table or column also follows the `db-migration` skill.
7. `make <project>-before-commit`.

A screen that needs data from several slices gets an endpoint under `bff`, which calls slices and holds no
rule of its own.
