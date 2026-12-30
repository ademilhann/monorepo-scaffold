##@ Software factory

FACTORY_SUITES := $(shell find scripts -path '*/tests/*.test.sh' | sort)

SCAFFOLD ?= https://github.com/ademilhann/sf-scaffold
REF ?= main
FROM ?=
TAG ?=
SKILLS ?=
PACK ?=
MONTH ?=

.PHONY: factory-update skill-pack agent-runs factory-sync factory-check doc-links factory-test factory-unit-test $(FACTORY_SUITES)

factory-sync: ## Generate workflows, agent files and make targets from factory.yml
	@node factory/bin/sync.mjs

factory-check: ## Fail when a generated file does not match factory.yml
	@node factory/bin/sync.mjs --check

factory-update: ## Take over the newer factory files of the scaffold, on a branch of its own
	@node factory/bin/update.mjs --source "$(SCAFFOLD)" --ref "$(REF)"

skill-pack: ## Add a skill pack to every coding agent, or update one: FROM=<git address> TAG= SKILLS=skills ONLY=<skill,skill> PACK=
	@node factory/bin/skill-pack.mjs --from "$(FROM)" $(if $(TAG),--ref "$(TAG)") $(if $(SKILLS),--folder "$(SKILLS)") $(if $(ONLY),--only "$(ONLY)") $(if $(PACK),--name "$(PACK)")

agent-runs: ## Show what the agents did in CI this month and what it cost: MONTH=2026-12
	@bash scripts/agent/records.sh show "$(MONTH)"

doc-links: ## Link every document to its neighbours, in the order of doc/README.md
	@node factory/bin/doc-links.mjs

factory-test: ## Test the factory itself; add -k -j4 to run in parallel

# A product keeps the tests of the factory packed, so there they run in a copy that is unpacked first.
ifeq ($(wildcard factory/shelf.json.gz),)
factory-test: factory-unit-test $(FACTORY_SUITES)
else
factory-test:
	@env -u MAKEFLAGS -u MAKELEVEL node factory/bin/factory-test.mjs
endif

factory-unit-test:
	@node --test 'factory/tests/*.test.mjs'

$(FACTORY_SUITES):
	@bash $@
