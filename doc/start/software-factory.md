# What a software factory is

A coding agent writes code fast. What decides whether that helps is everything around it: is the request clear, does
the code fit, is it tested, is it safe to release, and what happens when it was not. In a software factory those
questions have a machine, and people keep two jobs: **say what is needed** and **decide whether it goes out**.

```mermaid
flowchart LR
  Request([You: a request]) --> Analyse[Analyse<br/>asks only business questions]
  Analyse --> Plan[Plan<br/>and its technical review]
  Plan --> Build[Build<br/>test first]
  Build --> Verify[Verify<br/>checks and review]
  Verify --> PR[Pull request<br/>summary, risk, manual steps]
  PR --> Approve([You: Approve])
  Approve --> Release[Merge, build, deploy]
  Release --> Watch{Does it answer?}
  Watch -- yes --> Done([Live])
  Watch -- no --> Back[Roll everything back<br/>lock, and open the revert]
```

That is the short version. The two sections below show [every step](#the-whole-factory) and
[what each person does](#who-does-what).

## What makes it safe

- **Rules are checked, not remembered.** Each project fails its build when a dependency points the wrong way. A fix must
  bring a test that fails on the old code. A deleted or loosened test shows up on top of the pull request.
- **Risk is visible.** The changed paths decide whether a pull request is `risk:high`, and a risky one runs more tests
  before the merge.
- **One gate, and it is yours.** Nothing merges or deploys without an approver. The gate fails closed: a check that never
  ran counts as missing.
- **The way back is automatic.** A release that does not answer is taken back as a whole and further releases of the same
  apps wait until someone looked.
- **Agents cannot change the rules that hold them.** Repairs in CI may not touch the factory, the workflows or the hooks.

## The whole factory

Yellow is a person, purple is a coding agent, blue is a machine that follows fixed rules. Follow the arrows from the top: every way in ends
in the same pull request, and every pull request goes out through the same gate.

```mermaid
flowchart TB
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17
  classDef bad fill:#ffd1d1,stroke:#c0392b,color:#3a0d0d

  subgraph IN["1. A request comes in"]
    direction LR
    Dev(["Developer<br/>asks the agent<br/>on their machine"]):::person
    Issue(["Approver<br/>labels an issue<br/>agent-ready"]):::person
    Colleague(["Colleague<br/>describes a change<br/>in the portal"]):::person
  end

  subgraph TEAM["2. Agents build it"]
    direction TB
    Analyst["Analyst<br/>reads the code, asks<br/>business questions once"]:::agent
    Planner["Planner<br/>spec, plan, a test<br/>for every criterion"]:::agent
    Architect["Architect<br/>checks the plan<br/>before code exists"]:::agent
    Coder["Session agent<br/>failing test first,<br/>then the code"]:::agent
    Verifier["Verifier and reviewers<br/>same checks as CI"]:::agent
    Writer["Release writer<br/>summary, assumptions,<br/>manual steps"]:::agent
    Analyst --> Planner --> Architect --> Coder --> Verifier --> Writer
    Architect -. "findings, at most 2 rounds" .-> Planner
    Verifier -. "red, at most 3 rounds" .-> Coder
  end

  CiAgent["Agent in CI<br/>test first, own branch"]:::agent
  PortalAgent["Portal agents<br/>clear summary, build,<br/>before and after"]:::agent
  PortalCheck["Portal server<br/>refuses files a request<br/>may not touch"]:::machine
  Hooks["Hooks on the machine<br/>secrets, forbidden<br/>commands, commit message"]:::machine

  Dev --> Analyst
  Issue --> CiAgent
  Colleague --> PortalAgent --> PortalCheck
  Writer --> Hooks

  PR["Pull request<br/>a bot or the agent opens it"]:::machine
  Hooks --> PR
  CiAgent --> PR
  PortalCheck --> PR

  subgraph CHECKS["3. CI checks it"]
    direction TB
    Prepare["Prepare<br/>branch, commit names,<br/>secrets, generated files,<br/>risk label"]:::machine
    Check["Every changed project<br/>architecture, unit tests,<br/>migrations, and for a fix<br/>a test that failed before"]:::machine
    Risky["Only when risk is high<br/>every test and<br/>the critical flows"]:::machine
    Results{"All green?"}:::machine
    Repair["Agent repairs it<br/>at most 2 times"]:::agent
    Explain["Agent explains the failure<br/>in a comment"]:::agent
    Prepare --> Check --> Results
    Prepare --> Risky --> Results
    Results -- "no, agent branch" --> Repair
    Results -- "no, any other branch<br/>or no attempts left" --> Explain
    Repair -- "new commit" --> Prepare
    Explain -- "the author fixes it" --> Prepare
  end
  PR --> Prepare

  Decide{"Approver reads<br/>summary, risk,<br/>assumptions,<br/>weakened tests"}:::person
  Results -- "yes, with a short digest" --> Decide
  Repair ~~~ Decide
  Explain ~~~ Decide
  Change["Agent in CI answers<br/>every comment on<br/>the same branch"]:::agent
  Decide -- "Request changes" --> Change -- "new commit" --> Prepare

  subgraph RELEASE["4. The release"]
    direction TB
    Gate{"Gate<br/>right person, last commit,<br/>checks green, no lock,<br/>manual steps ticked,<br/>request stayed in<br/>its folders"}:::machine
    Refused["release:refused<br/>a comment says why"]:::bad
    Before["Note the live versions<br/>and what was already down"]:::machine
    Wave1["APIs<br/>version, changelog, tests,<br/>image, scan, deploy,<br/>smoke check"]:::machine
    Wave2["Web apps and the rest<br/>the same steps"]:::machine
    Mobile["Mobile<br/>update over the air for 10%,<br/>or a store build"]:::machine
    Watch{"Watch<br/>does every<br/>address answer?"}:::machine
    Gate -- "no" --> Refused
    Gate -- "yes: squash merge" --> Before --> Wave1
    Wave1 -- "every API is live" --> Wave2 --> Watch
    Wave1 -- "every API is live" --> Mobile --> Watch
  end
  Decide -- "Approve or Merge" --> Gate
  Refused -. "fix it, approve again" .-> Decide

  subgraph END["5. The end"]
    direction LR
    Live["Live<br/>mobile update for everyone,<br/>result on the pull request"]:::good
    Back["Everything goes back<br/>to the noted versions"]:::bad
    Lock["release-lock issue<br/>stops these units,<br/>a revert waits"]:::bad
    Again(["Approver takes the revert<br/>or a fix through<br/>the same gate"]):::person
    Back --> Lock --> Again
  end
  Watch -- "yes" --> Live
  Watch -- "no" --> Back
  Wave1 -- "deploy failed" --> Back
  Wave2 -- "deploy failed" --> Back

  classDef zone fill:transparent,stroke:#8a94a6,stroke-dasharray:4 4
  class IN,TEAM,CHECKS,RELEASE,END zone
```

Three more machines work on their own:

- **`factory.yml`** holds every rule in this picture: who approves, what is risky, how often an agent may try, where things run.
- **`make factory-check`** refuses a pull request whose workflows no longer match that file.
- **`security.yml`** looks at the default branch on every push and once a week, while the repository is public.

## Who does what

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138

  Owner(["Owner"]):::person -- "sets up and writes the rules" --> Rules["factory.yml"]:::machine
  Colleague(["Colleague"]):::person -- "says what is needed" --> Agents["Coding agents"]:::agent
  Developer(["Developer"]):::person -- "hands over work, answers questions" --> Agents
  Agents -- "code, tests, explanation" --> PR["Pull request"]:::machine
  Rules -- "checks and limits" --> PR
  PR --> Approver(["Approver"]):::person
  Approver -- "Approve or Merge" --> Release["Release"]:::machine
  Release -- "live, or taken back" --> Customers(["Customers"]):::person
```

| Actor | Decides | Never has to |
|-------|---------|--------------|
| [Owner](#owner-set-it-up) | the rules, the projects, where they run | write a workflow |
| [Developer](#developer-work-with-the-agent) | what to build, the answers to business questions | open the pull request or deploy |
| [Approver](#approver-decide) | whether it goes out | merge, tag or deploy by hand |
| [Colleague](#colleague-ask-in-the-portal) | what should be different, and whether the result is right | see code or GitHub |
| [Coding agent](#coding-agent-build-within-limits) | how it is built | - |

One person can be all of them. In a small team the owner, the developer and the approver usually are the same.

### Owner: set it up

```mermaid
flowchart TB
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  A(["make init<br/>answer the questions"]):::person --> B["Creates projects,<br/>workflows, agent files<br/>and manifests"]:::machine
  B --> C["make init-doctor<br/>lists what is missing"]:::machine
  C --> D{"Anything red?"}:::machine
  D -- "yes" --> E(["Pick one, follow its steps"]):::person --> C
  D -- "no" --> F["The factory runs"]:::good
  F --> G(["Later: edit factory.yml<br/>or run make add-project"]):::person
  G --> H["make factory-sync<br/>writes the generated<br/>files again"]:::machine
  H --> I(["Commit, pull request,<br/>Approve"]):::person --> F
```

Read next: [Getting started](getting-started.md), [factory.yml](../reference/factory-yml.md), [GitHub](../guide/github.md).

### Developer: work with the agent

```mermaid
flowchart TB
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  Start{"Where do you<br/>want to work?"}:::person
  Start -- "on my machine, with an agent" --> A(["Say what you want and<br/>use the agent-team skill"]):::person
  Start -- "on my machine, by hand" --> M(["Branch like feat/search,<br/>test first, then<br/>before-commit"]):::person
  Start -- "nowhere, let CI do it" --> I(["Write an issue"]):::person

  A --> Q["Agent asks all its questions<br/>in one message"]:::agent
  Q --> R(["Answer, or say ok to<br/>what it recommends"]):::person
  R --> W["Spec, plan, code, checks"]:::agent
  M --> P(["Push and open<br/>the pull request"]):::person
  I --> L(["An approver adds<br/>the agent-ready label"]):::person --> X["Agent builds it in CI"]:::agent

  W --> PR["Pull request"]:::machine
  P --> PR
  X --> PR
  PR --> C{"Checks green?"}:::machine
  C -- "no, agent branch" --> F["Agent repairs it, 2 times"]:::agent --> C
  C -- "no, your branch" --> G(["Read why, fix, push"]):::person --> C
  C -- "yes" --> Z["Waits for the approver"]:::good
```

Read next: [Your first change](first-change.md), [Coding agents](../guide/coding-agents.md), [Local development](../guide/local-development.md).

### Approver: decide

```mermaid
flowchart TB
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17
  classDef bad fill:#ffd1d1,stroke:#c0392b,color:#3a0d0d

  A(["Read the pull request:<br/>what changes, what was<br/>assumed, risk,<br/>weakened tests"]):::person
  A --> B{"Is it right?"}:::person
  B -- "no" --> C(["Request changes, or<br/>mention the agent<br/>in a comment"]):::person
  C --> D["Agent corrects it<br/>on the same branch"]:::agent --> A
  B -- "yes" --> E{"Open manual steps?"}:::person
  E -- "yes" --> F(["Do them and tick the boxes"]):::person --> G
  E -- "no" --> G(["Approve, or Merge<br/>when it is your own"]):::person
  G --> H{"Gate"}:::machine
  H -- "refused" --> I["A comment says<br/>what is missing"]:::bad --> A
  H -- "passed" --> J["Merge, release, watch"]:::machine
  J -- "answers" --> K["Live. Nothing left to do"]:::good
  J -- "does not answer" --> L["Taken back,<br/>releases locked"]:::bad
  L --> M(["Approve the revert, or a fix<br/>that says Closes #lock"]):::person --> H
```

Read next: [Release](../guide/release.md), [When something goes wrong](../guide/troubleshooting.md).

### Colleague: ask in the portal

This one exists when you add the [Business requests](../guide/business-requests.md) project.

```mermaid
sequenceDiagram
  autonumber
  actor C as Colleague
  participant P as Portal
  participant A as Agents
  actor V as Approver
  participant R as Release

  C->>P: What should be different, in own words, with photos
  P->>A: Read the code
  alt the product can already do it
    A-->>C: Shows where and how
  else it is a real change
    loop until it is clear
      A-->>C: One question at a time in plain language
      C->>A: Answer
    end
    A-->>C: Summary of the change
    C->>P: Approve the summary
    P->>A: Build, test, take pictures
    A-->>C: Before and after
    opt not quite right
      C->>A: Ask for a correction
      A-->>C: New before and after
    end
    C->>P: Approve the result
    P->>P: Refuse files a request may not touch
    P->>V: Pull request
    V->>R: Approve
    R-->>P: Live
    P-->>C: Your change is live
  end
```

### Coding agent: build within limits

```mermaid
flowchart TB
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef bad fill:#ffd1d1,stroke:#c0392b,color:#3a0d0d

  A["Reads AGENTS.md,<br/>skills and<br/>decision rules"]:::agent --> B{"Is something unclear?"}:::agent
  B -- "business: who, what, which data" --> C(["Asks the requester"]):::person --> D
  B -- "technical" --> E["Decides, and writes it<br/>under Assumptions"]:::agent --> D
  B -- "new service, secret or dependency" --> F(["Asks an approver"]):::person --> D
  D["Writes the failing test,<br/>then the code"]:::agent --> G{"Hooks"}:::machine
  G -- "secret, blocked command,<br/>protected file" --> H["Stopped, with the reason"]:::bad --> D
  G -- "fine" --> I["Pushes a branch with<br/>an agent prefix"]:::agent
  I --> K["Writes the summary, and<br/>an open box for each step<br/>only a person can do"]:::agent
  K --> J["Release bot opens<br/>the pull request"]:::machine
  J --> L(["The approver decides"]):::person
```

An agent never merges, approves, deploys, ticks a manual step or loosens a test. The [decision rules](../agent-team/decision-rules.md) have
the whole list, and [Workflows](../reference/workflows.md) names the file behind each step.

## What it is not

It does not replace knowing what to build, and it does not make a wrong request right. It pays off from the first
project on, but you still read what you approve.
