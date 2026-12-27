SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

APPS := $(notdir $(patsubst %/index.html,%,$(wildcard src/ui/*/index.html)))
APP ?= web

.PHONY: install dev build $(APPS:%=build-%) typecheck arch-check test-unit test before-commit audit docker-build

install: ## Install the dependencies
	npm ci

dev: ## Start one app: APP=web; PORT sets the port, 5173 by default
	APP_TYPE=$(APP) npx vite

build: $(APPS:%=build-%) ## Build every app into dist/<app>

$(APPS:%=build-%): build-%:
	APP_TYPE=$* npx vite build

typecheck: ## Check the types; the shared kernel is checked without the DOM
	npx tsc
	npx tsc -p tsconfig.kernel.json

arch-check: ## Check that dependencies point inward and the kernel needs no DOM
	npx vitest run tests/unit/architecture.test.ts
	npx tsc -p tsconfig.kernel.json

test-unit: ## Run the unit tests
	npx vitest run

test: test-unit build ## Run every test and build every app

audit: ## Look for known vulnerabilities in the dependencies
	npm audit --omit=dev --audit-level=high

before-commit: typecheck test-unit ## Run everything a commit has to pass

docker-build: ## Build the image of one app: APP=web
	docker build --build-arg APP_TYPE=$(APP) -t ms-ui-$(APP):dev .
