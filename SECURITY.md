# Security

Please report a vulnerability in private: **Security → Report a vulnerability** on GitHub. Never open an issue for it.
Say what is affected, how to reproduce it and what an attacker gains. You get an answer within a week. Only the latest version of the
default branch gets fixes.

What this repository does on its own:

- a secret scan before every commit and on every pull request
- actions pinned by commit, images scanned before they are pushed, updates by Dependabot
- workflows with the least rights they need; the jobs that run a coding agent on foreign input hold no token that can write
- no deploy without the approval of a named person
