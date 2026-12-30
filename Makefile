# Start here: make help
#
# The targets live in make/*.mk. Every project has its own Makefile that answers the same contract
# (doc/reference/make-contract.md), and make/projects.mk forwards `make <project>-<target>` to it.

SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
.DELETE_ON_ERROR:
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules --no-print-directory

PROJECTS :=
UNITS :=
DEV_UNITS :=

-include make/projects.mk
include make/setup.mk
include make/factory.mk
include make/quality.mk
include make/release.mk
-include make/kubernetes.mk

.PHONY: help
help: ## Show this list
	@awk 'BEGIN { FS = ":.*?## " } \
		/^##@ / { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) } \
		/^[a-zA-Z0-9_%-]+:.*?## / { printf "  \033[36m%-24s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@printf '\nProjects: %s\n' "$(or $(strip $(PROJECTS)),none yet (run make init))"
	@printf 'Per project: make <project>-<target>, listed by make help-<project>\n'
