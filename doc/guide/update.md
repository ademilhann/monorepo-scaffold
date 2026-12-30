[Documentation](../README.md) / Guides

# Update from the scaffold

Your repository is yours; nothing updates it on its own. To take over newer factory files:

```bash
make factory-update
```

It needs a clean working tree and makes a branch `chore/update-factory-…`, so nothing happens to your main branch. It compares three things:
the scaffold you started from, the scaffold of today and your files. What only the scaffold changed comes in, what only you changed stays.
Then it runs `make factory-sync`. It commits and pushes nothing.

1. Look at it: `git diff --cached`.
2. Prove it: `make factory-test`.
3. Commit, push and open a pull request like for any other change. To drop it, `git reset --hard`, go back to your branch and delete this one.

**What it covers.** `factory/`, `scripts/`, `make/`, `Makefile`, `.githooks/`, `templates/`, `doc/`, `AGENTS.md` and the rules in `factory.yml`. Never
your projects under `code/`: a newer template reaches only projects you add later. A file you deleted stays deleted.

**What you did not choose** stays out. Your repository holds only the parts you use; the others are packed in `factory/shelf.json.gz`, and the update renews them there. Choose one later, in the panel or with `make init-doctor`, and its files come out of it. The tests of the factory are packed too: `make factory-test` runs them in a copy.

**When both changed the same lines**, the file is listed as a conflict and git refuses to commit until you solved it. Solve it, `git add` it, then run `make factory-sync`.

`factory/scaffold.json` remembers the commit you are on. Before the first update the command finds the closest one itself. `REF=<branch or tag>` takes
another version and `SCAFFOLD=<address>` another copy, for example a fork on your own server. `factory/LICENSE` stays, because the scaffold is under the MIT license.

**A repository made before this command existed** gets it once by hand:

```bash
git fetch https://github.com/ademilhann/sf-scaffold main
git checkout FETCH_HEAD -- factory/bin/update.mjs factory/lib/update.mjs
git commit -m "chore: add the update command"
node factory/bin/update.mjs
```

---

[Previous: When something goes wrong](troubleshooting.md) · [All documents](../README.md) · [Next: factory.yml](../reference/factory-yml.md)
