##@ Quality

RANGE ?= origin/main...HEAD

.PHONY: check test review secret-scan

check: $(PROJECTS:%=%-before-commit) ## Run every check of every project before a commit

test: $(PROJECTS:%=%-test) ## Run every test of every project

review: ## Let the coding agent review this branch: RANGE=origin/main...HEAD
	@bash scripts/agent/review.sh range "$(RANGE)"

secret-scan: ## Look for secrets in the staged changes
	@bash scripts/security/secret-scan.sh
