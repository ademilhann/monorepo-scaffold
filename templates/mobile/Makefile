SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

CHANNEL ?= production

.PHONY: install dev web build typecheck arch-check test-unit test-scripts test before-commit audit ota-precheck

install: ## Install the dependencies
	npm ci

dev: ## Start Expo; press w for the browser, i for iOS, a for Android
	npx expo start

web: ## Start the app in the browser
	npx expo start --web

build: ## Bundle the JavaScript of both platforms into dist/
	npx expo export --platform ios --platform android

typecheck: ## Check the types
	npx tsc --noEmit

arch-check: ## Check that dependencies point inward and nothing needs a browser
	npx jest tests/unit/architecture.test.ts

test-unit: ## Run the unit tests
	npx jest

test-scripts: ## Run the tests of the release scripts
	bash scripts/eas.test.sh
	bash scripts/ota-precheck.test.sh
	bash scripts/ota-verify-bundle.test.sh

test: test-unit test-scripts ## Run every test

audit: ## Look for known vulnerabilities in the dependencies
	npm audit --omit=dev --audit-level=critical

before-commit: typecheck test ## Run everything a commit has to pass

ota-precheck: ## Tell whether an update over the air reaches the apps on CHANNEL
	bash scripts/ota-precheck.sh $(CHANNEL)
