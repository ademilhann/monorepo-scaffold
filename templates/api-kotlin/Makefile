SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

# Maven runs on the JDK the pom asks for, wherever it is installed, whatever JAVA_HOME says.
JAVA_VERSION := $(shell sed -nE 's|.*<java.version>([0-9]+)</java.version>.*|\1|p' pom.xml)
JDK_FINDER := $(firstword $(wildcard ../../../scripts/env/jdk.sh ../../scripts/env/jdk.sh))
JDK := $(if $(JDK_FINDER),$(shell bash $(JDK_FINDER) $(JAVA_VERSION)))
ifneq ($(JDK),)
export JAVA_HOME := $(JDK)
endif

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

.PHONY: install dev build arch-check test-unit test-journey test before-commit audit docker-build

install: ## Download the dependencies
	mvn -q -B dependency:go-offline

dev: ## Start the API; PORT sets the port, 8080 by default
	mvn -q spring-boot:run

build: ## Build the jar without running the tests
	mvn -q -B package -DskipTests

arch-check: ## Check that dependencies point inward
	mvn -q -B test -Dtest='com.ms.api.arch.**'

test-unit: ## Run the unit tests
	mvn -q -B test -Dtest='com.ms.api.unit.**'

test-journey: ## Start the application and call its endpoints
	mvn -q -B test -Dtest='com.ms.api.journey.**'

test: ## Run every test
	mvn -q -B test

audit: build ## Look for known vulnerabilities in the jar; needs Docker
	docker run --rm -v "$(CURDIR)/target:/scan:ro" -v trivy-cache:/root/.cache/trivy \
		aquasec/trivy:0.75.0 rootfs --scanners vuln --severity CRITICAL --exit-code 1 /scan

before-commit: test ## Run everything a commit has to pass

docker-build: ## Build the image
	docker build -t ms-api:dev .
