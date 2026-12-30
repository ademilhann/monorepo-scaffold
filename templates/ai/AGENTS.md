# sf-ai: AI assistant

A Go server that answers a chat, and the React chat it serves. `make dev` starts both on `PORT` (8080 by default).
Without a key a scripted agent answers, so it runs and tests cost nothing.

| Variable | Meaning |
|----------|---------|
| `AI_PROVIDER` | `claude` (default), `openai`, `gemini` or `ollama` |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | the key of that provider; `OLLAMA_API_KEY` only when your server asks for one |
| `AI_MODEL` | another model than the default of the provider; Ollama has no default |
| `AI_URL` | another address, such as `http://ollama.internal:11434/v1`; any server that speaks the OpenAI chat API works |
| `DATABASE_URL` | `postgres://...`, `mysql://...` or `sqlite:///data/chat.db`. Empty keeps conversations in memory |

| Folder | Holds |
|--------|-------|
| `internal/request` | the conversation, its rules, and the `Store` and `Agent` ports |
| `internal/account` | who is asking |
| `internal/store` | keeps conversations: in memory, or in Postgres, MySQL or SQLite with one schema file for each |
| `internal/agent` | the scripted agent, the Claude adapter, the adapter for every OpenAI-compatible API, and the prompts |
| `internal/web` | the HTTP edge |
| `internal/app` | wires everything |
| `ui` | the chat |

- Another provider is another entry in `internal/agent/provider.go`, or another implementation of `request.Agent`. No other
  package may know a provider.
- A schema file runs at every start, so a change to it must be safe to run again. Change all three. `TEST_DATABASE_URL` runs
  the store tests on a real server; without it they use a SQLite file.
- SQLite is one file: put it on a disk that outlives a release, and run one replica.
- Text from a model is data: the chat renders it as text, never as markup, and nothing executes it.
- There is no sign-in. Add one, and a limit per person, before the address is public: every message costs money.
- Imports in `ui` start with `@/`, which is `ui/src`. A relative path fails the tests.
- `make dev-ui` serves the chat with hot reload next to a running server.
