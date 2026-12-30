#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

status=0
GITLEAKS="${RUNNER_TEMP}/gitleaks"

step() {
  echo "== $1"
  shift
  "$@" || status=1
}

scan_commits() {
  bash scripts/security/pr-secret-scan.sh install "$GITLEAKS" \
    && GITLEAKS_BIN="${GITLEAKS}/gitleaks" bash scripts/security/pr-secret-scan.sh scan "$CI_MERGE_REQUEST_DIFF_BASE_SHA" "$HEAD_SHA"
}

test_factory() {
  if grep -qE '^(factory|scripts/|make/|\.githooks/|Makefile$)' "${NOTES}/changed-files.txt"; then
    env -u FACTORY_JSON -u FACTORY_ROOT PATH="${GITLEAKS}:${PATH}" make -k -j4 -O factory-test
  else
    echo "The factory did not change."
  fi
}

bash "${JOBS_DIR}/steps.sh" pull_request || status=1
step "Scan the commits for secrets" scan_commits
step "Check the generated files against factory.yml" make factory-check
step "Run the tests of the factory" test_factory
exit "$status"
