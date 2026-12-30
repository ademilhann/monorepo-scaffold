# %%product.title%%

%%product.description%%

<!-- factory:projects -->
<!-- factory:end -->

## Start

```bash
make panel           # everything in the browser: set up, start, change, send
make init-doctor     # what is set up, what is missing, and help with it
make settings        # those settings in the terminal
make plan            # how GitHub and the generated files differ from factory.yml
make apply           # make them match, after one question
make send            # commit and push what you changed, or open a pull request
make latest          # bring the newest main branch to this machine
make install         # dependencies of every project, and the git hooks
make env             # the files with the values of this machine
make factory-update  # take over a newer scaffold, on a branch
make help            # everything else, including make dev-<unit>
```

## Work

1. Describe the work in an issue with the `agent-ready` label, or hand it to your coding agent with the
   `agent-team` skill.
2. Look at the pull request: its summary, its assumptions and its manual steps.
3. Approve. The release merges, builds, deploys, watches, and takes everything back when an app does not answer.

- [Tutorial](doc/start/tutorial.md): everything once, click by click, with every word explained
- [Guide for agents and people](AGENTS.md)
- [Documentation](doc/README.md): start with [what a software factory is](doc/start/software-factory.md), then find [your part](doc/README.md#your-part)
- [Every rule of the factory](factory.yml)

Built with [sf-scaffold](https://github.com/ademilhann/sf-scaffold).
