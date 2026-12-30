# sf-api: Go

Prints Hello World. `make dev` starts it on `PORT` (8080 by default).

| Request | Answer |
|---------|--------|
| `GET /_monitoring/ready` | `OK` |
| `GET /api/v1/greetings?name=Ada` | `{"message":"Hello Ada"}` |
| `GET /bff/v1/home` | `{"greeting":"Hello World","version":"0.1.0"}` |

`CORS_ORIGIN` names the origin a browser may call from; empty allows none.

## Package structure

Everything lives below `internal`. Dependencies point to the ring above, never down:

| Ring | Holds | Knows |
|------|-------|-------|
| `tech` | what every ring may use: `Fault` | nothing |
| `tool` | small tools without business meaning | `tech` |
| `cs` | services every module shares, such as settings | `tech`, `tool` |
| `iam` | users and access | `tech`, `tool` |
| `modules/<slice>` | the business, one slice for each concept | the rings above; other slices only through a client or a message |
| `api` | the HTTP edge: errors, CORS, readiness | everything above |
| `bff` | answers made for one screen | everything above but `api` |

### A slice

The greeting slice is the smallest working example. A full one looks like this:

```
modules/order/
  domain/                      order.go: the aggregate, and value objects such as order_number.go
    command/                   create_order_command.go: what a change needs
      handler/                 create_order_command_handler.go: one for each command
    repo/                      order_repo.go: the port of the persistence
      criteria/                order_criteria.go: a read that takes more than an id
    service/                   order_query_service.go: reads, and rules that span aggregates
    client/                    customer_client.go: a port to another slice or service
    event/                     order_created_message.go: what others may react to
  infrastructure/              order_dao.go: fulfils the repo
    client/                    customer_client_impl.go: fulfils the client, translates to the types of this slice
  rest/
    controller/                order_controller.go: reads the request, calls its manager
    manager/                   order_manager.go: request to command, service or handler, answer to response
    dto/req/  dto/resp/        create_order_req.go, create_order_response.go
    dto/converter/             order_resp_converter.go
  listener/                    customer_order_listener.go: reacts to a message of another slice
  job/                         work on a schedule
```

### Where a new file goes

| You write | It goes to | Not when |
|-----------|------------|----------|
| a rule about one object's own data | a method of that object in `domain` | it needs a second aggregate: `domain/service` |
| something that changes state | a command and its handler | it only reads: `domain/service` |
| data of another slice | a port in `domain/client`, its adapter in `infrastructure/client` | never import the other slice from anywhere else |
| a reaction to another slice | a message in its `domain/event`, a listener here | the caller needs the answer: a client |
| a field only one audience may see | a second controller, manager and response (`OrderAdminController`) | never a flag on the shared one |
| an answer that joins several slices | `bff/<screen>` | one slice has it all: its own `rest` |
| a helper without business words | `tool`, or `tech` when every ring needs it | it names a business concept: the slice that owns it |
| a setting | `cs`; the slice receives the value | never read the environment in a slice |

### Rules

- Create a folder with its first file. An empty layer is not a rule somebody forgot.
- `domain` knows no framework, no `rest` and no `infrastructure`. `rest` and `infrastructure` do not know each other.
- A controller knows its manager and nothing of `domain`. `bff` reads services, never a repo.
- A slice reaches another one in two places only: an adapter in `infrastructure/client` reads its `domain`, and a
  `listener` reads its `domain/event`. `cs` and `iam` do not know each other.
- An aggregate changes by returning a new one. A database entity never leaves `infrastructure`.
- Every state change goes through a command handler. Reads never do.
- A broken rule is a `Fault` with a code (`greeting.name-too-long`); clients translate the code.
- The suffix of a file decides its folder, and the architecture test checks the ones above.

## Good to know

- The `new-api-slice` skill is the recipe for a new slice or endpoint.
- `internal/app` wires everything. Only the standard library is used; a dependency has to earn its place.
- `internal/architecture_test.go` checks the rings from `go list`.
- A test sits beside its file. Packages of a slice share names such as `client`; import them with an alias when two meet.
- `VERSION` holds the version; the release writes it.
