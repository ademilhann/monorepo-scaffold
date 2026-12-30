# Quality cases

`cases.json` holds chat cases and build cases. Half ask for something new, half change something that exists; a test keeps
it that way. The ones here fit the start page of the UI template. Replace them with real requests of your product as soon as
it has some: a case is worth most when it is a request the agents once got wrong.

They run with Claude only, and by hand, because every run spends money: a chat case costs about a dollar, a build case several dollars.

```bash
export ANTHROPIC_API_KEY=... REPOSITORY_URL=https://github.com/<owner>/<repo> REPOSITORY_READ_TOKEN=...
make eval                                          # every chat case
make eval ARGS="-kind build -at-once 2"            # every build case
make eval ARGS="-only greet-by-name,fix-live-data"
```

Run the chat cases after a change to `internal/agent/prompts/chat.md`, its tools or its model, and the build cases
after a change to `lead.md` or `reviewer.md`. The run uses the real service, engine and agents with a throwaway
database. A small model plays the requester from the `facts` of the case, and another model judges the result.

| Field | Meaning |
|-------|---------|
| `opening` | the first message of the requester |
| `facts` | what the requester knows and answers with; anything else gets "I don't know, you decide" |
| `ending` | `summary` when a change should come out of it, `closing` when not |
| `existing_way` | how the product already does it; the agent has to offer it |
| `loss` | what the change takes away; the agent has to ask about it |
| `must_cover` | lines the summary or the closing message has to say in its own words |

A chat case also fails when the agent uses a technical word or asks more than eight questions. A build case passes when
the patch applies, stays in the allowed folders and meets every acceptance line. The patch is kept in `eval/results/`, and
only its own pull request checks prove it.

The evaluation never opens a pull request. Each run creates its own agents in the Claude Console, because its
database is thrown away; archive them there from time to time.
