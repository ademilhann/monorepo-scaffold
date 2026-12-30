##@ Set up

CONFIG ?=
ENV_FILE ?= local
PORT ?= 0
OPEN ?= yes

.PHONY: ready init plan apply init-apply init-doctor panel settings add-project send latest install install-hooks dev env env-check doctor

ready: ## Look for the programs the first step needs, and install them after a question
	@bash scripts/env/ready.sh

init: ready ## Set everything up, question by question; run it again to go on where you stopped
	@node factory/bin/init.mjs $(if $(CONFIG),--config "$(CONFIG)")

plan: ready ## Show what make apply would change, here, on GitHub and where it runs; changes nothing
	@node factory/bin/init.mjs --plan

apply: ready ## Make everything match factory.yml, after one question; YES=1 answers it
	@node factory/bin/init.mjs --apply $(if $(YES),--yes)

init-apply: apply

init-doctor: ready ## Show what is set up and what is missing, and set up the one you choose; LIST=1 only prints it
	@node factory/bin/init.mjs --doctor $(if $(LIST),--list)

panel: ready ## Set up and change everything in the browser, only on this machine: PORT=4321 OPEN=no
	@node factory/bin/panel.mjs --port "$(PORT)" $(if $(filter no,$(OPEN)),--no-open)

settings: ready ## Change factory.yml in the terminal, setting by setting
	@node factory/bin/settings.mjs

add-project: ready ## Add one more project to an initialised repository
	@node factory/bin/add-project.mjs

send: ## Save everything you changed and send it to your Git host
	@node factory/bin/send.mjs

latest: ## Bring the newest version of the main branch to this machine
	@node factory/bin/latest.mjs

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
