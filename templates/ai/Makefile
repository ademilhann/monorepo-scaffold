SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

.PHONY: install dev dev-ui build arch-check test-unit test before-commit audit docker-build

install: ## Install the dependencies of the server and the chat
	go mod download
	npm --prefix ui ci

dev: ## Build the chat and start the server; PORT sets the port, 8080 by default
	cd ui && npx vite build
	go run ./cmd/server

dev-ui: ## Start the chat with hot reload next to a running server
	cd ui && npx vite

build: ## Build the chat and compile the server
	cd ui && npx vite build
	go build ./...

arch-check: ## Check that dependencies point inward
	go test -count=1 ./internal

test-unit: ## Run the tests of the server and the chat
	go test ./...
	cd ui && npx tsc && npx vitest run

test: test-unit ## Run every test

audit: ## Look for known vulnerabilities in the dependencies
	go run golang.org/x/vuln/cmd/govulncheck@latest ./...
	npm --prefix ui audit --omit=dev --audit-level=high

before-commit: arch-check test-unit ## Run everything a commit has to pass
	@unformatted="$$(gofmt -l cmd internal version.go)"; [ -z "$$unformatted" ] || { echo "run gofmt -w on: $$unformatted"; exit 1; }
	go vet ./...

docker-build: ## Build the image
	docker build -t sf-ai:dev .
