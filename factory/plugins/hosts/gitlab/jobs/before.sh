#!/usr/bin/env bash

set -eo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

bash "${JOBS_DIR}/deploy-tools.sh"
bash "${CI_SCRIPTS}/release-rollback.sh" snapshot "$UNITS" | tee "${NOTES}/versions.txt"
bash "${CI_SCRIPTS}/release-watch.sh" baseline | tee "${NOTES}/baseline.txt"
touch "${NOTES}/before-done"
