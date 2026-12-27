SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

.PHONY: install dev build arch-check test-unit test before-commit audit docker-build

install: ## Download the dependencies
	go mod download

dev: ## Start the API; PORT sets the port, 8080 by default
	go run ./cmd/server

build: ## Compile everything
	go build ./...

arch-check: ## Check that dependencies point inward
	go test -count=1 ./internal

test-unit: ## Run the unit tests
	go test ./...

test: test-unit ## Run every test

audit: ## Look for known vulnerabilities in the dependencies
	go run golang.org/x/vuln/cmd/govulncheck@latest ./...

before-commit: arch-check ## Run everything a commit has to pass
	@unformatted="$$(gofmt -l .)"; [ -z "$$unformatted" ] || { echo "run gofmt -w on: $$unformatted"; exit 1; }
	go vet ./...
	go test ./...

docker-build: ## Build the image
	docker build -t ms-api:dev .
