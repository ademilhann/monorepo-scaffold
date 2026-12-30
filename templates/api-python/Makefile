SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

ifdef OS
PROGRAMS := .venv/Scripts
SYSTEM_PYTHON := python
else
PROGRAMS := .venv/bin
SYSTEM_PYTHON := python3
endif
PYTHON := $(PROGRAMS)/python
UNITTEST := PYTHONPATH=src PYTHONDONTWRITEBYTECODE=1 $(PYTHON) -m unittest

.PHONY: install dev build arch-check test-unit test-journey test before-commit audit docker-build

install: ## Create .venv and install the dependencies
	$(SYSTEM_PYTHON) -m venv .venv
	$(PYTHON) -m pip install --quiet --disable-pip-version-check -r requirements.txt

dev: ## Start the API; PORT sets the port, 8080 by default
	$(PYTHON) src/main.py

build: ## Compile every module, which finds syntax errors
	$(PYTHON) -m compileall -q src

arch-check: ## Check that dependencies point inward
	$(UNITTEST) tests/unit/test_architecture.py

test-unit: ## Run the unit tests
	$(UNITTEST) $$(find tests/unit -name 'test_*.py')

test-journey: ## Call the endpoints of the whole application
	$(UNITTEST) $$(find tests/journey -name 'test_*.py')

test: test-unit test-journey ## Run every test

audit: ## Look for known vulnerabilities in the dependencies
	$(PYTHON) -m pip install --quiet --disable-pip-version-check pip-audit
	$(PROGRAMS)/pip-audit -r requirements.txt

before-commit: build test ## Run everything a commit has to pass

docker-build: ## Build the image
	docker build -t sf-api:dev .
