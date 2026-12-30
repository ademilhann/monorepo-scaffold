[Documentation](../README.md) / Guides

# AI assistant

The `ai` stack is a chat **your users** talk to. This page builds an example with it: the support helper of a shop.

It is not the portal for business requests. There your own team asks for a change to the software, and a pull request comes out.

| | `<product>-ai` | `<product>-requests` |
|---|---|---|
| Who writes | your customers | your colleagues |
| "Where is my order?" | is answered | does not belong here |
| "Add a filter to the order list" | does not belong here | becomes a pull request |
| It needs | a model | a model, a database, a GitHub App |

## The example
A customer writes *My order is three days late. Can I send it back?* The helper knows the rules of the shop and answers:

> Delivery can take up to five working days, so it may still arrive tomorrow. Once you have it you can return it within 14 days, unused
> and in its box. Would you like to know how?

## 1. Run it
```bash
make add-project          # choose "AI assistant", for example with the module name support
make init-doctor          # installs it
make dev-<product>-support
```
The wizard asks which model answers and where the conversations are kept. Enter takes Claude and Postgres; OpenAI, Gemini, Ollama, MySQL and
SQLite are there too, and `model` and `database` of the project in `factory.yml` change it later.

Without a key a scripted agent repeats what you write. That costs nothing, and the tests use it too.

## 2. Tell it who it is
Replace `internal/agent/prompts/chat.md`:

```markdown
You are the support helper of Corner Shop. Answer in the language of the person, in at most four sentences.

What you know:
- Delivery takes two to five working days.
- An item can be returned within 14 days of its arrival, unused and in its box. The money is back within a week.
- Damaged on arrival: ask for a photo and send the person to help@shop.example.

Rules:
- If the answer is not above, say that you do not know and give that address. Never guess a date, a price or a discount.
- You cannot see orders. Do not act as if you could.
- Do not talk about anything that has nothing to do with the shop.
```

What it must not do matters as much as what it knows. "You cannot see orders" keeps it from inventing one.

## 3. Give it a model and a database
*Settings of `<product>-support`* in `make init-doctor` asks for what your choice needs and sends it to your provider: the key, for Ollama the
address and the model, and `DATABASE_URL`. Without a database a restart forgets the conversations. SQLite is one file, so it needs a disk that
outlives a release.

For your own machine write `SHOP_SUPPORT__ANTHROPIC_API_KEY=...` into `.<product>/local.env`; the part before the two underscores is the name of
the unit. Another model than Claude also needs `SHOP_SUPPORT__AI_PROVIDER=openai`. The `AGENTS.md` of the project lists every variable.

Every message costs money. Set a spending limit at your provider, and add a sign-in or a limit per person before the address is public.

## 4. Let it look things up
To answer *Where is my order?* it has to ask your API. The template does not do this yet; it is the first thing you would build. Hand it to
your coding agent as an issue:

> The support helper can look up the state of an order. The customer gives the order number and the e-mail address, and only a matching
> pair returns something. `internal/request` declares a port `Orders`, a new package next to `store` calls the API, and `internal/agent`
> offers it to the model as a tool. The scripted agent answers from a fixed order, so the tests need no key.

The rings stay as they are: the model asks, your code decides what it may see.

## Other uses
- **A guide through your documents**: the texts go into the prompt, or behind a tool that searches them.
- **A product adviser**: it asks two or three questions and names items from your catalogue.
- **A writing aid for your team**: product texts, answers to reviews, summaries of long mails.

---

[Previous: Coding agents](coding-agents.md) · [All documents](../README.md) · [Next: Business requests](business-requests.md)
