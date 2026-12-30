---
name: run-and-check
description: Starts a unit, uses the changed part the way a person would, and stops it again. Use after every change of behaviour, before saying that something works, and when a bug has to be seen first.
---

# Run and check

Passing tests do not prove that the program starts or that a page shows anything. So start it and look.

```bash
make try-<unit>                                         # starts it, waits, asks its first address, stops it
make try-<unit> OPEN="/orders /orders/7"                # these addresses instead
RUN='curl -sf -X POST "$UNIT_URL/api/v1/orders" -d "{}"' make try-<unit>
make try-<ui unit> WITH=<api unit> OPEN=/orders         # with the API the page calls
```

It takes a free port, so a running `make dev` is not disturbed, reads the values of `make env`, and stops everything it
started. It fails when the unit does not start, when an answer is not a success, when a page is empty, when the console of
the browser shows an error, or when `RUN` fails. The units are in the table of `AGENTS.md`.

## What to look at
1. Take the acceptance criteria of the change, or the steps of the bug. Each one that a person can see becomes an address or
   a command. The `AGENTS.md` of the project lists its requests.
2. Look at the wrong way too: a missing field, an unknown id, a person without the right. `OPEN` fails on such an answer,
   so ask with `RUN` and compare the status: `test "$(curl -s -o /dev/null -w '%{http_code}' "$UNIT_URL/orders/0")" = 404`.
3. Read what comes back. A success with the wrong text is a failure.

| Unit | Look at |
|------|---------|
| API | the changed requests with their status and body, a good one and a refused one |
| UI, AI assistant, request portal | the changed page: the text under `reads`, the console, and the picture it names. Open the picture | <!-- line: stack.react, stack.ai, stack.requests -->
| Mobile | there is no address. `make <project>-web` shows it in a browser; what needs a phone is a step for a person | <!-- line: stack.expo -->

A click, a form or a sign-in needs more than one look: use the `chrome-devtools` skill when it is there, or a script of the
Playwright the project has, started with `RUN` against `$UNIT_URL`.

<!-- only: stack.ai, stack.requests -->
An AI assistant with a key in the local values spends money on every message. Without a key a scripted agent answers.
<!-- /only -->

## What to report
Every line that you ran, what came back, and what you could not look at with the reason. No browser on the machine means
the page was **not looked at**, never that it is fine. When something about starting a project surprised you, write it into
the `AGENTS.md` of that project, so that nobody has to find it out again.
