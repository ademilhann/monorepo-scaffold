##@ Software factory

FACTORY_SUITES := $(shell find scripts -path '*/tests/*.test.sh' | sort)

SCAFFOLD ?= https://github.com/ademilhann/sf-scaffold
REF ?= main

.PHONY: factory-update factory-sync factory-check doc-links factory-test factory-unit-test $(FACTORY_SUITES)

factory-sync: ## Generate workflows, agent files and make targets from factory.yml
	@node factory/bin/sync.mjs

factory-check: ## Fail when a generated file does not match factory.yml
	@node factory/bin/sync.mjs --check

factory-update: ## Take over the newer factory files of the scaffold, on a branch of its own
	@node factory/bin/update.mjs --source "$(SCAFFOLD)" --ref "$(REF)"

doc-links: ## Link every document to its neighbours, in the order of doc/README.md
	@node factory/bin/doc-links.mjs

factory-test: factory-unit-test $(FACTORY_SUITES) ## Test the factory itself; add -k -j4 to run in parallel

factory-unit-test:
	@node --test 'factory/tests/*.test.mjs'

$(FACTORY_SUITES):
	@bash $@
