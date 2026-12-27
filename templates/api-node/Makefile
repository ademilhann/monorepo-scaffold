SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

.PHONY: install dev build typecheck arch-check test-unit test-journey test before-commit audit docker-build

install: ## Install the dependencies
	npm ci

dev: ## Start the API and restart it on every change; PORT sets the port, 8080 by default
	npm run dev

build: typecheck ## Node runs the TypeScript source, so a build is a type check

typecheck: ## Check the types
	npx tsc

arch-check: ## Check that dependencies point inward
	npx vitest run tests/unit/architecture.test.ts

test-unit: ## Run the unit tests
	npx vitest run tests/unit

test-journey: ## Start the server and call its endpoints
	npx vitest run tests/journey

test: ## Run every test
	npx vitest run

audit: ## Look for known vulnerabilities in the dependencies
	npm audit --omit=dev --audit-level=high

before-commit: typecheck test ## Run everything a commit has to pass

docker-build: ## Build the image
	docker build -t ms-api:dev .
