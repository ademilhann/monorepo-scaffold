[Documentation](../README.md) / Start

# Tutorial: a bakery goes online

Mina bakes bread. Her neighbours want to see what is fresh today, and she wants a web page for it. She has never written a program.
In this tutorial you do what Mina does, click by click. At the end her page runs on your computer, and you know how a change
reaches everybody.

You need about an hour, a computer with macOS, Windows or Linux, and an account at one of the AI tools.

> [!NOTE]
> Everything here also works without this page: the panel explains every question where it asks it. Does a word look strange?
> [The words you will meet](#the-words-you-will-meet) are at the end.

## 1. A few lines in a terminal

A terminal is a window you type commands into. On a Mac it is an app called *Terminal*, on Windows it is *PowerShell*. You need it to open the panel; the rest happens in your browser.

The scaffold needs four small programs: `git`, `make`, `jq` and Node.js. On a Mac, [Homebrew](https://brew.sh) brings them. On Linux, [getting started](getting-started.md#1-four-programs) has the line.

```bash
brew install git make jq node
```

Then get your own copy and open the panel:

```bash
git clone --depth 1 https://github.com/ademilhann/sf-scaffold bakery
cd bakery && rm -rf .git && git init -b main
make panel
```

**On Windows** these lines do the same. After the first one, close PowerShell and open it again:

```powershell
winget install --exact --id Git.Git
git clone --depth 1 https://github.com/ademilhann/sf-scaffold bakery
cd bakery
Remove-Item -Recurse -Force .git
git init -b main
.\make panel
```

Later, whenever this page says `make`, write `.\make`.

Is a program missing or too old? Then the last line says which one and offers to install it, before anything else happens.

Your browser opens. Leave the terminal window open: the panel works as long as it does.

## 2. Say what you want

Press **Start**. The first question is how you want to set it up. Mina takes **Suggest everything**, because then she is asked only what
nobody else can know:

| The panel asks | Mina answers |
|----------------|--------------|
| What is your product called? | Bakery |
| What does it do? One sentence | Neighbours see what is fresh today. |
| What do you want to build? | A website or a web app |

Before anything is created you see the whole choice: which AI writes the code, where the code is kept, which parts there will be. Say yes,
and the folder fills with a small program that already runs. Only what you chose is in it.

![The overview of the panel: what is done, what is open, and a button for each step](../images/panel.png)

## 3. See it run

Press **Start your product** and choose **Everything**. After a moment a green line appears on top with an address.
Click it. *Hello World* is not bread yet, but it is yours: a page, a server behind it, and tests for both.

**Stop it** ends it again. Nobody else has seen anything; all of this is on your computer.

## 4. Work through the list

The overview lists what is done and what is still open. Whatever a program can do alone is already done.
What is left needs you: to sign in, to press *Create* on a website, to choose a license. **Set up** explains each one and does it with you.

Not today? Close the browser. The list is there when you come back with `make panel`.

## 5. Ask for the first change

Open the folder `bakery` in your AI tool and say what you want, in your own words:

> Use the agent-team skill: show a list of today's bread with its price on the first page.

It asks before it guesses: does the list change every day? Who writes it? Answer like you would answer a baker's apprentice. Then it plans, writes
the tests, writes the code and runs the checks.

Look at the result with **Start your product**. Not what you meant? Say so. That costs nothing here.

## 6. Send it

The AI opens a *pull request*: a page that says what changed, what the AI assumed, and what could go wrong. Read the top of it. You don't have to
read the code.

Did you change something yourself, a setting for example? Then **Send my changes** does the same for you.

- Is it right? Press **Approve**, or **Merge** when you opened it yourself.
- Is it not? Write what is wrong. The AI goes on from there.

This press is the only thing that puts something online, and no AI can do it for you.

## 7. Put it online, when you are ready

Until now the page runs only at home. To give it an address, it needs a place to run. In the overview, press **Change** next to
*Where it runs* and take one; [Deploy](../guide/deploy.md) compares them. Most of them cost money.

From then on every approved change goes out on its own. The factory watches the page afterwards, and when it stops answering, it puts the version from
before back.

## 8. Change a rule

Mina finds that one repair attempt is enough. She opens **Settings**, then **Work on its own**. Every setting says what it does, what is possible and what
is usual. **Review and save** shows what will change, before it does.

All settings live in one file, `factory.yml`. The last tab of the panel shows it: click a line, and the explanation appears next to it.

## The words you will meet

| Word | What it means |
|------|---------------|
| repository | the folder of your product, with its whole history |
| Git host | the website that keeps a copy of it, runs the checks and starts releases |
| branch | a side copy where a change grows until it is good. `main` is the one that counts |
| commit | one saved step in the history, with a line that says why |
| pull request | the page where a change waits for your yes. Some hosts call it merge request |
| merge | the change becomes part of `main` |
| release, deploy | the new version goes online |
| agent | an AI that does work, not only talks: it reads files, writes code, runs the checks |
| skill | a page of know-how an agent reads before a certain kind of work |
| on the server, CI | computers of your Git host that check every change, also while you sleep |
| test | a small program that uses your product and complains when something is wrong |
| image | your program packed in a box, so that it runs the same everywhere |
| key, token, secret | a password for programs. It never belongs into the repository, and the factory looks for it |
| terminal | a window you type commands into |

Now follow [your first change](first-change.md) through the whole factory, or read [what each part of it does](software-factory.md) in five short chapters.

---

[Previous: What a software factory is](software-factory.md) · [All documents](../README.md) · [Next: Getting started](getting-started.md)
