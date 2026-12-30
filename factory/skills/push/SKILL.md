---
name: push
description: Pushes the current branch to its remote. Use when the user asks to push. Never forces, tags or opens a pull request.
---

# Push

1. Refuse on the default branch and on a release branch: pushing a release branch releases it.
2. Say which commits go out: `git log --oneline @{u}..HEAD`, or against the default branch the first time.
3. `git push -u origin <branch>`. With `REVIEW=1` the reviewers and the security agent look at the branch first,
   and a blocker stops the push; see the `ci-cd` skill.
4. When the remote moved on, `git fetch` and merge. Never rebase a pushed branch and never force.
