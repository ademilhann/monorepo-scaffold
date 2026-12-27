SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

.PHONY: install dev build arch-check test-unit test before-commit audit docker-build

install: ## Install the dependencies
	@echo "nothing to install yet"

dev: ## Start the server; PORT sets the port, 8080 by default
	sh server.sh

build: ## Build the project
	@echo "nothing to build yet"

arch-check: ## Check the boundaries of the project
	@echo "no boundaries yet"

test-unit: ## Run the unit tests
	sh server.test.sh

test: test-unit ## Run every test

audit: ## Look for known vulnerabilities in the dependencies
	@echo "no dependencies yet"

before-commit: arch-check test-unit ## Run everything a commit has to pass

docker-build: ## Build the image
	docker build -t ms-custom:dev .
