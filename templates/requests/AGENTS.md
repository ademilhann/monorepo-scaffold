# ms-requests: business requests

A colleague writes what should change, an agent asks until a summary is clear, the colleague approves it, agents build it,
the colleague sees before and after, and the server opens the pull request. A Go server, React screens, Postgres and Claude
Managed Agents. `make dev` runs all of it with scripted agents on `PORT` (8080 by default, sign in with `demo` and
`demo-password`); it needs Docker and costs nothing.

| Folder | Holds |
|--------|-------|
| `internal/request` | a request and its states, the rules of the repository, the engine, and the ports |
| `internal/account` | users, invitations, sessions |
| `internal/rules` | `rules.json`: what a request may change, generated from `factory.yml` |
| `internal/store` | Postgres, in the schema `request_portal`; the server creates its tables |
| `internal/agent` | Claude Managed Agents: prompts, tools, sessions |
| `internal/github` | checks a patch, pushes the branch, opens the pull request, follows the release |
| `internal/push` | web push notifications |
| `internal/web` | the HTTP edge |
| `internal/app` | wires everything |
| `internal/demo` | scripted agents for `make dev` and the tests |
| `internal/evaluation`, `eval` | tries the prompts with the real agents: `make eval`, see [eval/README.md](eval/README.md) |
| `ui` | the screens |

## Rules
- `request` and `account` import only the standard library. The outer packages do not know each other. `make arch-check`
  proves both.
- **The agents hold no key.** They read the repository with a token that cannot write. The server checks every patch against
  `rules.json` and pushes it. Never give a session a write token.
- `rules.json` is generated: change `factory.yml` and run `make factory-sync`. A test compares it with
  `scripts/ci/release-gate.sh`, which refuses the same files again before a release. This project is outside its own rules,
  so a request can never change the program that publishes requests.
- What an agent writes is data. A screen shows it as text or as Markdown without HTML, and nothing runs it.
- Every session has a limit in dollars, and the month has one. A new call to a model needs both.
- `internal/github` reads the words of `scripts/ci/release-report.sh` to know that a change is live. A test ties the two.
- **One replica.** The engine decides alone about every open request.
- `schema.sql` runs at every start, so a change to it must be safe to run again.
- A `.tsx` file shows a state and calls an action. Texts, formats and decisions live in `ui/src/view.ts`, `fetch` in
  `ui/src/api.ts`.

## Settings of the real server

| Variable | Meaning |
|----------|---------|
| `DATABASE_URL` | Postgres; the user has to be able to create a schema, or to own `request_portal` |
| `ANTHROPIC_API_KEY` | pays for the agents |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` | GitHub App with write access to contents and pull requests; `\n` may stand for a line break |
| `ADMIN_LOGIN`, `ADMIN_NAME`, `ADMIN_PASSWORD` | the first user, who invites the others |
| `SITE_URL` | public address, for links and notifications |
| `TIME_ZONE` | when it is night for notifications, such as `Europe/Berlin`; UTC by default |
| `CHAT_LIMIT_USD`, `BUILD_LIMIT_USD`, `MONTH_LIMIT_USD` | 3, 20 and 180 by default |

`deploy/database.sql` is for a database that is shared with the product: run it as its owner after creating a user
`request_portal`. It gives that user its own schema and fails when the user could read any other table.

`make dev-ui` serves the screens with hot reload next to a running server.
