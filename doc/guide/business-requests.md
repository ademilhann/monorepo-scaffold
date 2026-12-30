[Documentation](../README.md) / Guides

# Business requests

The `requests` stack is a small product of its own. It lets people who do not program ask for a change:

1. A colleague writes what should be different, in their own words, with photos or files if they like.
2. An agent reads the code, says so when the product can already do it, and asks until a summary is clear.
3. The colleague approves the summary. Agents build the change, test it and take pictures of before and after.
4. The colleague approves the result, or asks for a correction.
5. The server opens the pull request. From there the factory takes over: checks, your Approve, release, watch.
6. The colleague hears when it is live.

You see every request, its cost and the pull request behind it. The person who asked sees no code. [Colleague](../roles/colleague.md)
tells it from their side; it is a good page to send them with the invitation.

## Try it
```bash
make add-project                 # choose "Business requests"
make install
make dev-<product>-requests      # sign in with demo / demo-password
```
This needs Docker for a throwaway database, except with SQLite, and costs nothing: scripted agents play a finished conversation and build.

## Choose the model
The wizard asks for it; `model` of the project in `factory.yml` changes it later.

| | Claude (default) | OpenAI, Gemini or Ollama |
|---|---|---|
| Talks to the colleague | Claude | the model you chose, which reads the code with tools of the portal |
| Writes the code | Claude, on a machine of Anthropic | the agent of `agents.ci_runner` in GitHub Actions, or the one `agents.jobs.implement` names |
| Who can read the request | you and the portal | everybody who can see the Actions of the repository; **in a public one, that is everybody** |
| Limit for one build | `BUILD_LIMIT_USD` | `ci.agent` and `agents.monthly_usd` in `factory.yml`; the portal does not see this cost |
| A photo of the colleague | is seen by both | is seen in the conversation, not by the one who writes the code |
| A PDF of the colleague | is read by both | is read by neither; ask for text instead |

So a portal without Claude can still build with Claude Code, and the other way round nothing changes. This needs GitHub, and the App of the
portal needs *Actions: read and write*. An App that `make init-doctor` creates has it; add it by hand to an older one and accept the change
on the page of its installation.

## Turn it on
`make init-doctor` asks for all of this under *Settings of `<unit>`*: it takes the release bot as the App, makes the admin password and
sends everything to your provider. What you need for it:

1. **The model.** For Claude, create an API key in the [Claude Console](https://platform.claude.com). The agents run as
   [Managed Agents](https://platform.claude.com/docs/en/managed-agents/overview), a beta that is billed by tokens and session time.
   For another one it is the key of that provider, or the address and the model of your Ollama server. The model has to be able to call tools.
2. **GitHub App.** [Create one](https://github.com/settings/apps/new) with no webhook and read and write for *Contents* and
   *Pull requests*, install it on this repository, and generate a private key. The App of the
   release bot has these rights already and can be used.
3. **Database.** Postgres, MySQL or SQLite, as chosen in the wizard. On Postgres the server creates its schema `request_portal`; to share
   the database of your product, look at `deploy/database.sql` in the project first. MySQL gets an empty database of its own. SQLite is one
   file and needs a disk that outlives a release.
4. **Settings.** The project's `AGENTS.md` lists them. Give them to the service at your provider, or on Kubernetes as the
   secret `<unit>-env` ([Deploy](deploy.md)). Write the private key on one line with `\n` for the line breaks.
5. **Sign in** as the admin and invite your colleagues from *Users*.

To run the real server on your machine, put the settings into `.<product>/local.env` as `<UNIT>__DATABASE_URL=...` and run
`bash scripts/env/with-env.sh local <unit> make <project>-start`.

## What a request may change
`factory.yml` decides, and both the server and the release gate enforce it:

| Key | Says |
|-----|------|
| `ci.release.request_paths` | the folders inside every project that are open to requests |
| `ci.release.request_extra_paths` | what is open outside the projects |
| `ci.risk.gates` | what stays closed everywhere |
| `open_to_requests: false` on a project | the whole project is closed; the portal itself always is |

After a change run `make factory-sync`: it writes the rules into the portal, which has to be released to know them.

## Cost
A conversation ends at 3 dollars, a build at 20, and new work stops when the month reaches 180. `CHAT_LIMIT_USD`,
`BUILD_LIMIT_USD` and `MONTH_LIMIT_USD` change that. With a model you name yourself, `AI_PRICE_USD` tells the portal what it costs. *Metrics* shows what was spent, by whom and on what.

## Make it yours
- The agents answer in the language the person writes in. The screens are in English; their texts are in `ui/src`.
- `product.title` and `product.description` in `factory.yml` tell the agents what the product is. A good description helps.
- `internal/briefing/prompts` holds what the agents are told. Try a change with `make <project>-eval`, with Claude only; it spends money, and
  `eval/README.md` explains how to write cases from your own requests.
- It runs as one replica, because the engine decides alone about every open request.

---

[Previous: AI assistant](ai-assistant.md) · [All documents](../README.md) · [Next: GitHub](github.md)
