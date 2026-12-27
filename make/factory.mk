##@ Software factory

FACTORY_SUITES := $(shell find scripts -path '*/tests/*.test.sh' | sort)

.PHONY: factory-sync factory-check doc-links factory-test factory-unit-test $(FACTORY_SUITES)

factory-sync: ## Generate workflows, agent files and make targets from factory.yml
	@node factory/bin/sync.mjs

factory-check: ## Fail when a generated file does not match factory.yml
	@node factory/bin/sync.mjs --check

doc-links: ## Link every document to its neighbours, in the order of doc/README.md
	@node factory/bin/doc-links.mjs

factory-test: factory-unit-test $(FACTORY_SUITES) ## Test the factory itself; add -k -j4 to run in parallel

factory-unit-test:
	@node --test 'factory/tests/*.test.mjs'

$(FACTORY_SUITES):
	@bash $@
