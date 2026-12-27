# ms-api: Kotlin, Spring Boot

Prints Hello World. `make dev` starts it on `PORT` (8080 by default).

| Request | Answer |
|---------|--------|
| `GET /_monitoring/ready` | `OK` |
| `GET /api/v1/greetings?name=Ada` | `{"message":"Hello Ada"}` |
| `GET /bff/v1/home` | `{"greeting":"Hello World","version":"0.1.0"}` |

`CORS_ORIGIN` names the origin a browser may call from; empty allows none.

| Ring | Holds |
|------|-------|
| `tech` | what every ring may use: `Fault` |
| `tool` | small tools without business meaning |
| `cs`, `iam` | settings of the application; users and access |
| `modules/<slice>` | the business, one slice each: `domain`, `infrastructure`, `rest` |
| `api`, `bff` | the HTTP edge; answers made for one screen |

- `domain` uses no framework and no other slice. It asks through a port that `infrastructure` fulfils.
- A broken rule is a `Fault` with a code (`greeting.name-too-long`); clients translate the code.
- The greeting slice is the reference; the `new-slice` skill is the recipe.
- `ArchitectureTest` reads bytecode, so a `const val` that crosses a ring is invisible to it.
- `unit` tests start no Spring context. `journey` tests start the whole application and call it over HTTP.
- `pom.xml` holds the version; the release writes it.
