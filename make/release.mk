##@ Release by hand (the normal way is to approve a pull request)

UNIT ?=
BUMP ?= patch
YES ?=

.PHONY: deploy undo k8s-bootstrap

deploy: ## Release one unit from this machine: UNIT=ms-api BUMP=patch|minor|major
	@bash scripts/env/with-env.sh deploy "$(UNIT)" env YES=$(YES) bash scripts/deploy/manual.sh "$(UNIT)" "$(BUMP)"

undo: ## Put the previous version of one unit back: UNIT=ms-api
	@bash scripts/env/with-env.sh deploy "$(UNIT)" bash scripts/deploy/unit.sh undo "$(UNIT)"

k8s-bootstrap: ## Create the namespace and the image pull secret of every cluster target
	@bash scripts/env/with-env.sh deploy "" bash scripts/deploy/k8s-bootstrap.sh
