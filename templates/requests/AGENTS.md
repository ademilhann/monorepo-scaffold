# sf-requests: business requests

A colleague writes what should change, an agent asks until a summary is clear, the colleague approves it, agents build it,
the colleague sees before and after, and the server opens the pull request. A Go server, React screens, a database
(Postgres, MySQL or SQLite) and a model (Claude, OpenAI, Gemini or Ollama). `make dev` runs all of it with scripted agents on `PORT` (8080 by default, sign in with `demo` and
`demo-password`); it needs Docker, except with SQLite, and costs nothing.

| Folder | Holds |
|--------|-------|
| `internal/request` | a request and its states, the rules of the repository, the engine, and the ports |
| `internal/account` | users, invitations, sessions |
| `internal/rules` | `rules.json`: what a request may change, generated from `factory.yml` |
| `internal/database` | what differs between Postgres, MySQL and SQLite |
| `internal/store` | keeps everything; `schema/` has one file for each database, and the server creates its tables |
| `internal/briefing` | what the agents are told and which tools they have, for every model |
| `internal/agent` | Claude: talks and builds as Managed Agents |
| `internal/chat` | every other model: talks through the OpenAI chat API and reads the code with tools of its own |
| `internal/duo` | sends a conversation to one of them and a build to the other |
| `internal/github` | checks a patch, pushes the branch, opens the pull request, follows the release; `workshop.go` builds in CI |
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
- Every session has a limit in dollars, and the month has one. A new call to a model needs both. A build in CI is the exception:
  the portal does not see what it costs, so `ci.agent` and `agents.monthly_usd` in `factory.yml` limit it.
- `internal/github` reads the words of `scripts/ci/release-report.sh` to know that a change is live. A test ties the two.
- **One replica.** The engine decides alone about every open request.
- The schema runs at every start, so a change to it must be safe to run again. Change all three files.
- `scripts/database.env` is generated too: it names the database that `make dev` and the tests start.
- A `.tsx` file shows a state and calls an action. Texts, formats and decisions live in `ui/src/view.ts`, `fetch` in
  `ui/src/api.ts`.

## Settings of the real server

| Variable | Meaning |
|----------|---------|
| `DATABASE_URL` | `postgres://...` (the user has to be able to create a schema, or to own `request_portal`), `mysql://...` (an empty database of its own) or `sqlite:///data/portal.db` (on a disk that outlives a release) |
| `AI_PROVIDER` | `claude` (default), `openai`, `gemini` or `ollama`. It talks; with all but Claude, the workflow `build-request.yml` writes the code |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | the key of that provider; `OLLAMA_API_KEY` only when your server asks for one |
| `AI_MODEL`, `AI_URL` | another model or address, both needed for Ollama; not used with Claude |
| `AI_PRICE_USD` | dollars per million tokens, `2/10` for in and out. Needed with a model of your own choice, so that the limits work |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` | GitHub App with write access to contents and pull requests, and to actions when CI writes the code; `\n` may stand for a line break |
| `ADMIN_LOGIN`, `ADMIN_NAME`, `ADMIN_PASSWORD` | the first user, who invites the others |
| `SITE_URL` | public address, for links and notifications |
| `TIME_ZONE` | when it is night for notifications, such as `Europe/Berlin`; UTC by default |
| `CHAT_LIMIT_USD`, `BUILD_LIMIT_USD`, `MONTH_LIMIT_USD` | 3, 20 and 180 by default |

`deploy/database.sql` is for a Postgres that is shared with the product: run it as its owner after creating a user
`request_portal`. It gives that user its own schema and fails when the user could read any other table.

`make dev-ui` serves the screens with hot reload next to a running server.
