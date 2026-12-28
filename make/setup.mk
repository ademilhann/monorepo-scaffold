##@ Set up

CONFIG ?=
ENV_FILE ?= local

.PHONY: init init-apply init-doctor add-project install install-hooks dev env env-check doctor

init: ## Set everything up, question by question; run it again to go on where you stopped
	@node factory/bin/init.mjs $(if $(CONFIG),--config "$(CONFIG)")

init-apply: ## Set up on GitHub what needs no person, after one question; YES=1 answers it
	@node factory/bin/init.mjs --apply $(if $(YES),--yes)

init-doctor: ## Show what is set up and what is missing, and set up the one you choose; LIST=1 only prints it
	@node factory/bin/init.mjs --doctor $(if $(LIST),--list)

add-project: ## Add one more project to an initialised repository
	@node factory/bin/add-project.mjs

install: $(PROJECTS:%=%-install) install-hooks ## Install the dependencies of every project

install-hooks: ## Turn on the git hooks of this repository
	@git config core.hooksPath .githooks
	@echo "git hooks are on"

dev: ## Start every unit at once, except the mobile app; Ctrl-C stops them
	@$(MAKE) -j $(words $(DEV_UNITS)) $(DEV_UNITS:%=dev-%)

env: ## Create the local.env, deploy.env and github.env files of this machine
	@node factory/bin/env.mjs

env-check: ## Show which values local.env or deploy.env still lacks: ENV_FILE=local|deploy
	@bash scripts/env/with-env.sh $(ENV_FILE)

doctor: ## Check that this machine has the tools the projects need
	@bash scripts/env/doctor.sh
