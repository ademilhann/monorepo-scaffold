# ms-ai: AI assistant

A Go server that answers a chat, and the React chat it serves. `make dev` starts both on `PORT` (8080 by default).
Without `ANTHROPIC_API_KEY` a scripted agent answers, so it runs and tests cost nothing. With it, Claude answers;
`AI_MODEL` picks the model.

| Folder | Holds |
|--------|-------|
| `internal/request` | the conversation, its rules, and the `Store` and `Agent` ports |
| `internal/account` | who is asking |
| `internal/store` | keeps conversations; in memory, so a restart forgets them |
| `internal/agent` | the scripted agent, the Claude adapter and the prompts |
| `internal/web` | the HTTP edge |
| `internal/app` | wires everything |
| `ui` | the chat |

- Another provider is another implementation of `request.Agent`. No other package may know a provider.
- Text from a model is data: the chat renders it as text, never as markup, and nothing executes it.
- There is no sign-in. Add one, and a limit per person, before the address is public: every message costs money.
- Imports in `ui` start with `@/`, which is `ui/src`. A relative path fails the tests.
- `make dev-ui` serves the chat with hot reload next to a running server.
