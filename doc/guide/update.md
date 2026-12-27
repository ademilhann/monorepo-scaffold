[Documentation](../README.md) / Guides

# Update from the scaffold

Your repository is yours; nothing updates it on its own. To take over newer factory files:

```bash
git remote add scaffold https://github.com/ademilhann/monorepo-scaffold
git fetch scaffold main
git checkout -b chore/update-factory
git checkout scaffold/main -- factory scripts make .githooks Makefile templates
git diff --cached
make factory-sync && make factory-test
```

Look at the difference before you commit: your own changes to those folders are in it. New rules need their setting, so compare
the `ci` section of `factory.yml` with `git diff HEAD scaffold/main -- factory.yml`. `factory/LICENSE` stays, because the scaffold is under the MIT license.

---

[Previous: When something goes wrong](troubleshooting.md) · [All documents](../README.md) · [Next: factory.yml](../reference/factory-yml.md)
