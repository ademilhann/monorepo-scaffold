[Documentation](../README.md) / The story

# The whole picture

This is the map behind the five chapters, with every step and every way back. You do not need it to work with the factory.
Come here when you want to know what exactly happens between two steps, or what else can happen there.

Read it from the top. Every way in ends in the same pull request, and every pull request goes out through the same gate.

```mermaid
flowchart TB
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17
  classDef bad fill:#ffd1d1,stroke:#c0392b,color:#3a0d0d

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
    Coder["Coder<br/>failing test first,<br/>then the code"]:::agent
    Verifier["Verifier and reviewers<br/>same checks as CI"]:::agent
    Writer["Release writer<br/>summary, assumptions,<br/>manual steps"]:::agent
    Security["Security<br/>what could an<br/>attacker do?"]:::agent
    Analyst --> Planner --> Architect --> Coder --> Verifier --> Security --> Writer
    Security -. "a hole" .-> Coder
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
  Results -- "yes, with a short digest<br/>and a security review" --> Decide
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

| Part of the map | Its chapter |
|-----------------|-------------|
| 1. A request comes in | [A request comes in](request.md) |
| 2. Agents build it | [Agents build it](build.md) |
| 3. CI checks it | [Machines check it](checks.md) |
| 4. The release | [It goes out](release.md) |
| 5. The end | [When it breaks](recovery.md) |

Five more machines work on their own:

- **`factory.yml`** holds every rule in this picture: who approves, what is risky, how often an agent may try, where things run.
- **`make factory-check`** refuses a pull request whose workflows no longer match that file.
- **`security.yml`** looks at the default branch on every push and once a week, while the repository is public.
- **`retro.yml`** proposes the missing test or rule after a repair or a rollback.
- **`agent-runs.yml`** writes down what every agent did and what it cost.

---

[Previous: 5. When it breaks](recovery.md) · [All documents](../README.md) · [Next: Owner](../roles/owner.md)
