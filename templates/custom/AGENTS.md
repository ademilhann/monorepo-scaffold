# ms-custom: your own stack

A project the factory has no template for. It serves a static Hello World with a shell script. Replace everything except
the contract:

- `Makefile` keeps the targets `install`, `dev`, `build`, `arch-check`, `test-unit`, `test`, `before-commit` and `audit`.
- `Dockerfile` builds an image that listens on 8080 as a numeric user that is not root.
- `VERSION` holds the version; the release writes it.

Then set `health`, `logic`, `test_files` and `test_paths` for this project in `factory.yml`, so the release checks the right
address and the test guard knows which files are tests.
