.PHONY: k8s-bootstrap

k8s-bootstrap: ## Create the namespace and the image pull secret of every cluster target
	@bash scripts/env/with-env.sh deploy "" bash scripts/deploy/k8s-bootstrap.sh
