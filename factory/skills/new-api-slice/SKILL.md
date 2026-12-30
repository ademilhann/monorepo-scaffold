---
name: new-api-slice
description: Step by step recipe for a new endpoint, use case or slice in an API project, copied from the greeting slice. Use when adding, planning or reviewing one.
---

# New slice

The greeting slice is the smallest working example in every API project. Copy its shape, not its words. The `AGENTS.md`
of the project shows a full slice and says where each new file goes; read it first. Create a folder with its first file.

| Folder of the slice | Holds |
|---------------------|-------|
| `domain` | the aggregate and its value objects |
| `domain/command`, `domain/command/handler` | what a change needs, and one handler for each command |
| `domain/repo`, `domain/repo/criteria` | the port of the persistence, and reads that take more than an id |
| `domain/service` | reads, and rules that span aggregates |
| `domain/client` | a port to another slice or another service |
| `domain/event` | what others may react to |
| `infrastructure`, `infrastructure/client` | adapters: persistence, other slices and services |
| `rest/controller`, `rest/manager`, `rest/dto/{req,resp,converter}` | the HTTP edge of the slice |
| `listener`, `job` | reacts to a message of another slice; works on a schedule |

Every language uses the same folders, with its own file names.

1. **Journey test first**: call the endpoint through HTTP, see 404.
2. **Domain test, then domain.** A rule lives on the value object or the aggregate that owns the data. A
   broken rule is a `Fault` with a code such as `greeting.name-too-long`, never a message for people.
3. **Read or change?** A read is a method of the query service. A change is a command and its handler, never a service.
4. **Infrastructure.** One adapter for each port. Data of another slice comes through a port in `domain/client` and its
   adapter in `infrastructure/client`. A reaction to another slice is a `listener` on its `domain/event`.
5. **Rest.** The controller reads the request and calls its manager, nothing else. The manager turns the request into a
   command or a query and the answer into a response with a converter.
6. **Wire it** in `di` or `app`<!-- only: stack.kotlin --> (Spring does it on its own in Kotlin)<!-- /only -->.
7. **Who may call it?** A new endpoint checks that on the server. When only one audience may see a field, write a second
   controller, manager and response.
8. A new table or column also follows the `db-migration` skill.
9. `make <project>-before-commit`. Its architecture test checks the rings, the layers and that names fit their folder.

A screen that needs data from several slices gets an endpoint under `bff/<screen>`. It reads services, never a repo, and
holds no rule of its own.
