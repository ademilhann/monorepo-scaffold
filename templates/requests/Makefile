SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

# A throwaway database of the kind in scripts/database.env, or the one TEST_DATABASE_URL points at
WITH_DATABASE := bash scripts/with-database.sh
# What `make eval` runs, such as ARGS="-kind build"
ARGS ?=

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

.PHONY: install dev dev-ui start build arch-check test-unit test-e2e test eval audit before-commit docker-build

install: ## Install the dependencies of the server and the screens
	go mod download
	npm --prefix ui ci

dev: ## Run the product with scripted agents, free of charge; PORT sets the port, 8080 by default
	npm --prefix ui run build
	$(WITH_DATABASE) go run ./cmd/demo

dev-ui: ## Start the screens with hot reload next to a running server
	npm --prefix ui run dev

start: ## Run the real server; it needs the settings of AGENTS.md and spends money
	npm --prefix ui run build
	go run ./cmd/server

build: ## Build the screens and compile the server
	npm --prefix ui run build
	go build ./...

arch-check: ## Check that dependencies point inward
	go test -count=1 ./internal

test-unit: ## Run the tests of the server, on a throwaway database, and of the screens
	$(WITH_DATABASE) go test ./...
	npm --prefix ui run typecheck
	npm --prefix ui test

test-e2e: ## Drive the whole product in two browsers; CHROMIUM_PATH names an installed one
	bash scripts/browser.sh
	npm --prefix ui run build
	$(WITH_DATABASE) npm --prefix ui run test:e2e

test: test-unit test-e2e ## Run every test

eval: ## Try the prompts with the real agents; this spends money, see eval/README.md
	$(WITH_DATABASE) go run ./cmd/eval $(ARGS)

audit: ## Look for known vulnerabilities in the dependencies
	go run golang.org/x/vuln/cmd/govulncheck@latest ./...
	npm --prefix ui audit --omit=dev --audit-level=high

before-commit: arch-check test-unit ## Run everything a commit has to pass
	@unformatted="$$(gofmt -l cmd internal version.go)"; [ -z "$$unformatted" ] || { echo "run gofmt -w on: $$unformatted"; exit 1; }
	go vet ./...

docker-build: ## Build the image
	docker build -t sf-requests:dev .
